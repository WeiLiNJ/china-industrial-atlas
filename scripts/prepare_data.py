# -*- coding: utf-8 -*-
"""
Build all website data assets from raw_data.dta + ind_name.dta + cached GeoJSON.

Outputs (under site/public/data):
  meta.json              years, cities, industries, zones, notes
  total.bin              city total industrial output share of national total (%)   [SGR1]
  ind2/<code>.bin        2-digit industry share grids (lazy loaded)                  [SGR1]
  ind2_hhi.json          HHI by 2-digit industry and year (for the ranking chart)
  ind4/<hylb>.bin        4-digit industry share grids (lazy loaded)                  [SGR1]
  city_top/<year>.bin    top-6 4-digit industries per city-year (lazy loaded)        [CTG1]
  map/china-cities.bin   prefecture-level main map, WGS84 + Albers, delta-varint rings
  map/south-sea.bin      South China Sea inset (coastal provinces + islands + nine-dash line)
  map/provinces.bin      dissolved province boundary rings
  map/maps.meta.json     quantisation step (q) + feature/polygon structure metadata
"""
import json
import math
import os
import shutil
import struct
import warnings
from collections import defaultdict

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from pyproj import Transformer
from shapely.geometry import shape
from shapely.ops import unary_union

warnings.filterwarnings("ignore")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw_data.dta")
INDNAME = os.path.join(ROOT, "ind_name.dta")
GEO = os.path.join(ROOT, "scripts", "cache", "geo")
GEODIST = os.path.join(ROOT, "scripts", "cache", "geo_dist")
OUT = os.path.join(ROOT, "site", "public", "data")
if os.path.isdir(OUT):
    for sub in ("map", "ind2", "ind4", "city_top"):
        shutil.rmtree(os.path.join(OUT, sub), ignore_errors=True)
    for legacy in ("total.json", "ind2.json", "city_top.json"):
        legacy_path = os.path.join(OUT, legacy)
        if os.path.exists(legacy_path):
            os.remove(legacy_path)
for sub in ("map", "ind2", "ind4", "city_top"):
    os.makedirs(os.path.join(OUT, sub), exist_ok=True)

DECODE_COLS = ["dq_name", "prov", "zone", "hyly_name", "ind_name"]


# --------------------------------------------------------------------------
# 0. Compact binary encoders
# --------------------------------------------------------------------------
def write_varint(out: bytearray, v: int) -> None:
    while True:
        b = v & 0x7F
        v >>= 7
        if v:
            out.append(b | 0x80)
        else:
            out.append(b)
            break


def zigzag(v: int) -> int:
    return (v << 1) ^ (v >> 31)


def _quant_share(v: float) -> int:
    """Share in percent (0..100) -> uint16 with sqrt scaling (high precision for small values)."""
    q = int(round(math.sqrt(min(max(float(v), 0.0), 100.0) / 100.0) * 65535))
    return max(1, min(65535, q))


def encode_share_grid(grid) -> bytes:
    """SGR1: [magic][ny varint][nc varint] then per year: count, (delta-index, value) varints."""
    out = bytearray(b"SGR1")
    write_varint(out, len(grid))
    write_varint(out, len(grid[0]))
    for row in grid:
        nz = [(i, v) for i, v in enumerate(row) if v is not None and v > 0]
        write_varint(out, len(nz))
        prev = 0
        for k, (i, v) in enumerate(nz):
            write_varint(out, i if k == 0 else i - prev)
            prev = i
            write_varint(out, _quant_share(v))
    return bytes(out)


def encode_city_top_year(cities) -> bytes:
    """CTG1: [magic][nc varint] then per city: count byte, (hylb varint, share quant varint)*."""
    out = bytearray(b"CTG1")
    write_varint(out, len(cities))
    for entries in cities:
        out.append(len(entries))
        for h, v in entries:
            write_varint(out, int(h))
            write_varint(out, _quant_share(v))
    return bytes(out)


def encode_rings(rings, q: int) -> bytes:
    """Rings (metres) quantised by q, first point int32, rest zigzag-varint deltas."""
    out = bytearray()
    for ring in rings:
        write_varint(out, len(ring))
        x0 = int(round(float(ring[0][0]) / q))
        y0 = int(round(float(ring[0][1]) / q))
        out += struct.pack("<ii", x0, y0)
        px, py = x0, y0
        for pt in ring[1:]:
            qx = int(round(float(pt[0]) / q))
            qy = int(round(float(pt[1]) / q))
            write_varint(out, zigzag(qx - px))
            write_varint(out, zigzag(qy - py))
            px, py = qx, qy
    return bytes(out)


def fix_cn(s: pd.Series) -> pd.Series:
    """The .dta stores GBK bytes with no encoding tag -> decode via latin-1."""
    return s.str.encode("latin-1", "ignore").str.decode("gbk", "ignore")


# --------------------------------------------------------------------------
# 1. Load raw data
# --------------------------------------------------------------------------
print("Loading raw_data.dta ...")
df = pd.read_stata(
    RAW, columns=["year", "city", "dq_name", "prov", "zone", "hylb", "hyly_name", "ind", "ind_name", "value"]
)
for c in ["dq_name", "prov", "zone", "hyly_name", "ind_name"]:
    df[c] = fix_cn(df[c])
df["city"] = df["city"].astype(int)
df["year"] = df["year"].astype(int)
df["hylb"] = df["hylb"].astype(int)
df["ind"] = df["ind"].astype(int)
df["value"] = df["value"].astype(float)

years = sorted(df["year"].unique().tolist())
ny = len(years)
year_idx = {y: i for i, y in enumerate(years)}

# City master, sorted by code
city_master = (
    df[["city", "dq_name", "prov", "zone"]]
    .drop_duplicates("city")
    .sort_values("city")
    .reset_index(drop=True)
)
cities = city_master["city"].tolist()
nc = len(cities)
city_idx = {c: i for i, c in enumerate(cities)}
print(f"  years={ny} ({years[0]}-{years[-1]}), cities={nc}, rows={len(df)}")

# Industry names (use ind_name.dta; fix missing label for 2230)
dn = pd.read_stata(INDNAME)
for c in ["hyly_name", "ind_name"]:
    dn[c] = fix_cn(dn[c]).str.strip()
dn.loc[dn["hylb"] == 2230, "hyly_name"] = "纸制品业"  # name missing (#N/A) in source; GB/T 4754-1994 code 2230
inds2 = (
    dn[["ind", "ind_name"]].drop_duplicates().sort_values("ind").reset_index(drop=True)
)
inds4 = dn[["hylb", "hyly_name", "ind"]].sort_values("hylb").reset_index(drop=True)
assert set(inds4["hylb"]) == set(df["hylb"].unique())
ind2_codes = inds2["ind"].astype(int).tolist()
hylb_codes = inds4["hylb"].astype(int).tolist()


def to_grid(sub):
    """Build [ny][nc] rounded share grid; None where invalid."""
    arr = np.full((ny, nc), np.nan)
    if sub is None or len(sub) == 0:
        return [[None] * nc for _ in range(ny)]
    yi = sub["year"].map(year_idx).to_numpy()
    ci = sub["city"].map(city_idx).to_numpy()
    arr[yi, ci] = sub["share"].to_numpy()
    out = []
    for i in range(ny):
        row = []
        for j in range(nc):
            v = arr[i, j]
            if np.isnan(v) or not np.isfinite(v):
                row.append(None)
            else:
                row.append(round(float(v), 4))
        out.append(row)
    return out


# --------------------------------------------------------------------------
# 2. Shares
# --------------------------------------------------------------------------
print("Computing shares ...")
# total industrial output per city-year
tot = df.groupby(["year", "city"], as_index=False)["value"].sum()
nat_total = tot.groupby("year")["value"].transform("sum")
tot["share"] = np.where(nat_total > 0, tot["value"] / nat_total * 100.0, 0.0)
total_grid = to_grid(tot)
# sanity: sums to 100
for i, y in enumerate(years):
    s = sum(v for v in total_grid[i] if v is not None)
    assert abs(s - 100) < 0.05, (y, s)

# 2-digit
i2_nat = df.groupby(["year", "ind"], as_index=False)["value"].sum().rename(columns={"value": "_nat"})
i2 = df.groupby(["year", "city", "ind"], as_index=False)["value"].sum()
i2 = i2.merge(i2_nat, on=["year", "ind"], how="left")
i2["share"] = np.where(i2["_nat"] > 0, i2["value"] / i2["_nat"] * 100.0, 0.0)
ind2_shares = {}
for code in ind2_codes:
    sub = i2[i2["ind"] == code].copy()
    # city grid (city code is named 'city' here)
    arr = np.full((ny, nc), np.nan)
    arr[sub["year"].map(year_idx).to_numpy(), sub["city"].map(city_idx).to_numpy()] = sub["share"].to_numpy()
    ind2_shares[str(code)] = [
        [None if not np.isfinite(v) else round(float(v), 4) for v in row] for row in arr
    ]
    for i, y in enumerate(years):
        s = sum(v for v in ind2_shares[str(code)][i] if v is not None)
        assert abs(s - 100) < 0.05, (code, y, s)

# 4-digit
i4_nat = df.groupby(["year", "hylb"], as_index=False)["value"].sum().rename(columns={"value": "_nat"})
i4 = df.groupby(["year", "city", "hylb"], as_index=False)["value"].sum()
i4 = i4.merge(i4_nat, on=["year", "hylb"], how="left")
# 0 in the raw data is a real zero output, not a missing value. When the national
# total of an industry-year is 0 (all cities produced 0), every city's share is 0%.
i4["share"] = np.where(i4["_nat"] > 0, i4["value"] / i4["_nat"] * 100.0, 0.0)
ind4_grids = {}
for code in hylb_codes:
    sub = i4[i4["hylb"] == code].copy()
    arr = np.full((ny, nc), np.nan)
    arr[sub["year"].map(year_idx).to_numpy(), sub["city"].map(city_idx).to_numpy()] = sub["share"].to_numpy()
    ind4_grids[code] = [[None if not np.isfinite(v) else round(float(v), 4) for v in row] for row in arr]

# sanity: every cell is present (0 = real zero output); industry-year shares sum to 100 when national total > 0
for code in hylb_codes:
    nat_by_year = i4_nat[i4_nat["hylb"] == code].set_index("year")["_nat"].to_dict()
    for i, y in enumerate(years):
        row = ind4_grids[code][i]
        assert all(v is not None for v in row), (code, y)
        if nat_by_year.get(y, 0) > 0:
            assert abs(sum(row) - 100) < 0.05, (code, y, sum(row))
        else:
            assert all(v == 0 for v in row), (code, y)

# city top-6 4-digit industries by share of city's own total
print("Computing city top industries ...")
city_total_map = tot.set_index(["year", "city"])["value"]
i4["city_total"] = [
    city_total_map.get((y, c), np.nan) for y, c in zip(i4["year"], i4["city"])
]
i4["own_share"] = np.where(i4["city_total"] > 0, i4["value"] / i4["city_total"] * 100.0, np.nan)
i4_valid = i4[i4["own_share"].notna() & (i4["value"] > 0)]
top_map = {}
for (y, c), sub in i4_valid.groupby(["year", "city"]):
    top = sub.nlargest(6, "own_share")
    top_map[(year_idx[y], city_idx[c])] = [
        [int(h), round(float(s), 2)] for h, s in zip(top["hylb"], top["own_share"])
    ]
city_top = [
    [top_map.get((i, j), []) for j in range(nc)] for i in range(ny)
]

# --------------------------------------------------------------------------
# 3. GeoJSON: prefecture-level features matched to data cities
# --------------------------------------------------------------------------
print("Building map GeoJSON ...")
# --- datum & projection -----------------------------------------------------
# DataV GeoAtlas boundaries are GCJ-02; convert to WGS84, then project with the
# China-standard Albers equal-area conic (central meridian 105E, parallels 25N/47N).
ALBERS_CRS = (
    "+proj=aea +lat_0=0 +lon_0=105 +lat_1=25 +lat_2=47 "
    "+x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs"
)
_fwd = Transformer.from_crs("EPSG:4326", ALBERS_CRS, always_xy=True)
_inv = Transformer.from_crs(ALBERS_CRS, "EPSG:4326", always_xy=True)

SIMPLIFY_M = 800.0   # metres, ~0.007 deg; fine for a national map
ROUND_M = 10         # metres
NO_DATA_SEA = {"南海诸岛", "三沙市"}
SEA_PROVS = {"海南", "台湾省", "广东", "广西", "香港特别行政区", "澳门特别行政区"}

_GCJ_A = 6378245.0
_GCJ_EE = 0.00669342162296594323


def _gcj_tlat(x, y):
    ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * np.sqrt(np.abs(x))
    ret += (20.0 * np.sin(6.0 * x * np.pi) + 20.0 * np.sin(2.0 * x * np.pi)) * 2.0 / 3.0
    ret += (20.0 * np.sin(y * np.pi) + 40.0 * np.sin(y / 3.0 * np.pi)) * 2.0 / 3.0
    ret += (160.0 * np.sin(y / 12.0 * np.pi) + 320.0 * np.sin(y * np.pi / 30.0)) * 2.0 / 3.0
    return ret


def _gcj_tlng(x, y):
    ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * np.sqrt(np.abs(x))
    ret += (20.0 * np.sin(6.0 * x * np.pi) + 20.0 * np.sin(2.0 * x * np.pi)) * 2.0 / 3.0
    ret += (20.0 * np.sin(x * np.pi) + 40.0 * np.sin(x / 3.0 * np.pi)) * 2.0 / 3.0
    ret += (150.0 * np.sin(x / 12.0 * np.pi) + 300.0 * np.sin(x / 30.0 * np.pi)) * 2.0 / 3.0
    return ret


def _wgs84_to_gcj02(lng, lat):
    dlat = _gcj_tlat(lng - 105.0, lat - 35.0)
    dlng = _gcj_tlng(lng - 105.0, lat - 35.0)
    radlat = lat / 180.0 * np.pi
    magic = np.sin(radlat)
    magic = 1 - _GCJ_EE * magic * magic
    sqrtmagic = np.sqrt(magic)
    dlat = (dlat * 180.0) / ((_GCJ_A * (1 - _GCJ_EE)) / (magic * sqrtmagic) * np.pi)
    dlng = (dlng * 180.0) / (_GCJ_A / sqrtmagic * np.cos(radlat) * np.pi)
    return lng + dlng, lat + dlat


def gcj02_to_wgs84_coords(arr):
    """Vectorised iterative inverse of GCJ-02 -> WGS84. arr: Nx2 [lng, lat]."""
    lng0 = arr[:, 0].astype(float)
    lat0 = arr[:, 1].astype(float)
    lng_out = lng0.copy()
    lat_out = lat0.copy()
    for _ in range(6):
        glng, glat = _wgs84_to_gcj02(lng_out, lat_out)
        lng_out += lng0 - glng
        lat_out += lat0 - glat
    return np.column_stack([lng_out, lat_out])


def _to_albers(arr):
    x, y = _fwd.transform(arr[:, 0], arr[:, 1])
    return np.column_stack([x, y])


def clean_geom(g):
    if g is None or g.is_empty:
        return g
    if not g.is_valid:
        g = g.buffer(0)
    return g


def project_geom(g):
    """GCJ-02 lon/lat shapely geometry -> Albers (WGS84) projected geometry."""
    g = clean_geom(g)
    g = shapely.transform(g, gcj02_to_wgs84_coords)
    g = shapely.transform(g, _to_albers)
    return clean_geom(g)


def simplify_projected(g):
    try:
        gs = g.simplify(SIMPLIFY_M, preserve_topology=True)
    except Exception:
        gs = g
    return gs if gs is not None and not gs.is_empty else g


def geom_from_feature(f):
    return shape(f["geometry"])


def load_json(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


# extra no-data regions
nat_full = load_json(os.path.join(GEODIST, "100000_full.json"))
extra_names = {"710000": "台湾省", "810000": "香港特别行政区", "820000": "澳门特别行政区"}

# manual province outline files for municipalities
MUNI = {"110000": "北京市", "120000": "天津市", "310000": "上海市", "500000": "重庆市"}

features = []  # (name, geom, adcode, prov, zone, has_data)

# --- 安徽 / 山东 special historical reconstruction ---
ah = load_json(os.path.join(GEODIST, "340100.json"))
wh = load_json(os.path.join(GEODIST, "340200.json"))
ma = load_json(os.path.join(GEODIST, "340500.json"))
jn = load_json(os.path.join(GEODIST, "370100.json"))
dist_by_code = {}
for d in (ah, wh, ma, jn):
    for f in d["features"]:
        dist_by_code[str(f["properties"]["adcode"])] = geom_from_feature(f)

chaohu_codes = ["340181", "340124", "340281", "340522", "340523"]
chaohu_geom = unary_union([dist_by_code[c] for c in chaohu_codes])
laiwu_codes = ["370116", "370117"]
laiwu_geom = unary_union([dist_by_code[c] for c in laiwu_codes])
# districts consumed by the reconstructed historical units
consumed = set(chaohu_codes) | set(laiwu_codes)

data_names = set(city_master["dq_name"])
name_to_row = city_master.set_index("dq_name").to_dict("index")
name_to_id = city_master.set_index("dq_name")["city"].to_dict()

def city_row_from_name(nm):
    r = dict(name_to_row[nm])
    r["city"] = int(name_to_id[nm])
    return r

# collect candidate features per province
def add_feature(name, geom, adcode, prov, has_data):
    zone = name_to_row[name]["zone"] if has_data else None
    features.append(
        dict(name=name, geom=geom, adcode=str(adcode), prov=prov, zone=zone, has_data=has_data)
    )


# From province files: iterate over the 31 provinces present in the data + special
prov_meta = (
    city_master.groupby("prov").agg(adcode=("city", lambda s: int(s.min()))).reset_index()
)
# Simpler: map province short name -> 6-digit adcode from national full file
nat_prov = {f["properties"]["name"]: str(f["properties"]["adcode"]) for f in nat_full["features"]}
short_to_adcode = {
    "北京": "110000", "天津": "120000", "河北": "130000", "山西": "140000", "内蒙古": "150000",
    "辽宁": "210000", "吉林": "220000", "黑龙江": "230000", "上海": "310000", "江苏": "320000",
    "浙江": "330000", "安徽": "340000", "福建": "350000", "江西": "360000", "山东": "370000",
    "河南": "410000", "湖北": "420000", "湖南": "430000", "广东": "440000", "广西": "450000",
    "海南": "460000", "重庆": "500000", "四川": "510000", "贵州": "520000", "云南": "530000",
    "西藏": "540000", "陕西": "610000", "甘肃": "620000", "青海": "630000", "宁夏": "640000",
    "新疆": "650000",
}

# exact-name and normalized-name lookup among data cities
def norm(n):
    for suf in ["土家族苗族自治州", "布依族苗族自治州", "苗族侗族自治州", "哈尼族彝族自治州", "傣族景颇族自治州",
                "傈僳族自治州", "藏族羌族自治州", "彝族自治州", "白族自治州", "傣族自治州", "藏族自治州",
                "蒙古族自治州", "哈萨克自治州", "柯尔克孜自治州", "朝鲜族自治州", "回族藏族自治州",
                "黎族苗族自治州", "自治区", "自治州", "地区", "盟", "市"]:
        if n.endswith(suf) and len(n) > len(suf):
            return n[: -len(suf)]
    return n

data_by_norm = {}
for _, r in city_master.iterrows():
    data_by_norm.setdefault(norm(r["dq_name"]), []).append(r)
data_by_code = {int(r["city"]) * 100: r for _, r in city_master.iterrows()}

# map data city id -> geometry
matched_geom = {}
for prov_short, adcode in short_to_adcode.items():
    prov_cities = city_master[city_master["prov"] == prov_short]
    if adcode in ("110000", "120000", "310000", "500000"):
        outline = load_json(os.path.join(GEODIST, f"{adcode}_outline.json"))
        g = geom_from_feature(outline["features"][0])
        row = prov_cities.iloc[0]
        matched_geom[int(row["city"])] = g
        continue
    d = load_json(os.path.join(GEO, f"{adcode}.json"))
    for f in d["features"]:
        if f["properties"].get("level") != "city":
            continue
        fcode = str(f["properties"]["adcode"])
        fname = f["properties"]["name"]
        row = data_by_code.get(int(fcode))
        if row is None:
            # try exact name
            cname = fname
            if cname in name_to_row:
                row = city_row_from_name(cname)
        if row is None:
            # try normalized name
            cands = data_by_norm.get(norm(fname), [])
            cands = [c for c in cands if c["prov"] == prov_short]
            if len(cands) == 1:
                row = cands[0]
        if row is None:
            # fall back: exact city name in data
            if fname in data_names:
                row = city_row_from_name(fname)
        if row is None:
            continue
        cid = int(row["city"])
        g = geom_from_feature(f)
        # handle consumed districts for 合肥/芜湖/马鞍山/济南
        if fcode in ("340100", "340200", "340500", "370100"):
            # remove consumed geometry (by code? we need code of child; just difference by union)
            if fcode == "340100":
                g = g.difference(unary_union([dist_by_code[c] for c in ["340181", "340124"]]))
            if fcode == "340200":
                g = g.difference(dist_by_code["340281"])
            if fcode == "340500":
                g = g.difference(unary_union([dist_by_code[c] for c in ["340522", "340523"]]))
            if fcode == "370100":
                g = g.difference(unary_union([dist_by_code[c] for c in laiwu_codes]))
        matched_geom[cid] = g

# add reconstructed 巢湖 / 莱芜
for nm, code, geom in [("巢湖市", 3414, chaohu_geom), ("莱芜市", 3712, laiwu_geom)]:
    if code in city_idx:
        matched_geom[code] = geom

missing = [c for c in cities if c not in matched_geom]
print("  matched cities:", len(matched_geom), "missing:", missing)
assert not missing, f"Unmatched cities: {missing}"

# Extra no-data city features from province files (e.g. 三沙, 儋州, 省直辖县级)
data_geom_codes = set(int(c) * 100 for c in cities)
for prov_short, adcode in short_to_adcode.items():
    if adcode in ("110000", "120000", "310000", "500000"):
        continue
    d = load_json(os.path.join(GEO, f"{adcode}.json"))
    for f in d["features"]:
        if f["properties"].get("level") != "city":
            continue
        fcode = str(f["properties"]["adcode"])
        fname = f["properties"]["name"]
        if int(fcode) in data_geom_codes:
            continue
        # skip if it was matched by name to a data city (e.g. code changed but name matched)
        if fname in data_names:
            continue
        # skip if normalized name matches a data city in this province
        cands = [c for c in data_by_norm.get(norm(fname), []) if c["prov"] == prov_short]
        if len(cands) == 1:
            continue
        add_feature(fname, geom_from_feature(f), fcode, prov_short, False)

# Add all data cities as features
for _, row in city_master.iterrows():
    add_feature(row["dq_name"], matched_geom[int(row["city"])], int(row["city"]) * 100, row["prov"], True)

# Add no-data regions: Taiwan, HK, Macau, South China Sea islands
for f in nat_full["features"]:
    ad = str(f["properties"].get("adcode"))
    if ad in extra_names:
        add_feature(extra_names[ad], geom_from_feature(f), ad, extra_names[ad], False)
    elif ad == "100000_JD":
        g = geom_from_feature(f)
        if not g.is_empty:
            add_feature("南海诸岛", g, ad, "南海诸岛", False)

# Build projected geometries and binary map assets (WGS84 / Albers, quantised 100 m)
MAP_Q = 100  # metres per quantisation step


def main_centroid_proj(g):
    if g.geom_type == "MultiPolygon":
        g = max(g.geoms, key=lambda p: p.area)
    c = g.centroid
    return float(c.x), float(c.y)


def polys_for_geom(g):
    """Shapely Polygon/MultiPolygon -> [[ring_coords, ...], ...] (list of polygons)."""
    if g is None or g.is_empty:
        return []
    if g.geom_type == "Polygon":
        polys_raw = [g]
    elif g.geom_type == "MultiPolygon":
        polys_raw = list(g.geoms)
    else:
        return []
    return [
        [list(p.exterior.coords)] + [list(h.coords) for h in p.interiors]
        for p in polys_raw
        if not p.is_empty
    ]


city_meta = {}
out_features = []
geom_by_name = {}
for ft in features:
    g_proj = project_geom(ft["geom"])
    gs = simplify_projected(g_proj)
    cx, cy = main_centroid_proj(gs)
    lon, lat = _inv.transform(cx, cy)
    props = {
        "name": ft["name"],
        "adcode": ft["adcode"],
        "prov": ft["prov"],
        "hasData": bool(ft["has_data"]),
    }
    if ft["has_data"]:
        props["zone"] = ft["zone"]
        city_meta[ft["name"]] = {
            "x": int(round(cx)),
            "y": int(round(cy)),
            "lon": round(float(lon), 4),
            "lat": round(float(lat), 4),
        }
    out_features.append({"properties": props})
    geom_by_name[ft["name"]] = gs

# Main map excludes the far-south units; they go into the South China Sea inset.
main_features = [f for f in out_features if f["properties"]["name"] not in NO_DATA_SEA]
sea_features = [
    f for f in out_features
    if f["properties"]["name"] in NO_DATA_SEA or f["properties"]["prov"] in SEA_PROVS
]

# Province boundary rings = dissolve city polygons by province (for province-border overlay)
prov_geoms = defaultdict(list)
for f in main_features:
    prov_geoms[f["properties"]["prov"]].append(geom_by_name[f["properties"]["name"]])
MIN_RING_AREA = 3e6  # m^2 (~3 km^2), skip tiny islands
prov_rings_coords = []
for prov, gs_list in prov_geoms.items():
    u = clean_geom(unary_union(gs_list))
    if u is None or u.is_empty:
        continue
    parts = list(u.geoms) if u.geom_type == "MultiPolygon" else [u]
    for part in parts:
        if part.is_empty or part.area < MIN_RING_AREA:
            continue
        ring = list(part.exterior.coords)
        if len(ring) >= 3:
            prov_rings_coords.append(ring)

# Ensure unique names
names = [f["properties"]["name"] for f in out_features]
assert len(names) == len(set(names)), "duplicate feature names"


def encode_feature_set(feature_list):
    rings_flat = []
    metas = []
    for f in feature_list:
        props = f["properties"]
        name = props["name"]
        polys = polys_for_geom(geom_by_name[name])
        metas.append(
            {
                "name": name,
                "hasData": bool(props["hasData"]),
                "t": "P" if len(polys) <= 1 else "M",
                "polys": [len(p) for p in polys],
            }
        )
        for poly in polys:
            for ring in poly:
                rings_flat.append(ring)
    return encode_rings(rings_flat, MAP_Q), metas


map_dir = os.path.join(OUT, "map")
main_bin, main_meta = encode_feature_set(main_features)
sea_bin, sea_meta = encode_feature_set(sea_features)
prov_bin = encode_rings(prov_rings_coords, MAP_Q)
maps_meta = {
    "q": MAP_Q,
    "main": {"features": main_meta},
    "southSea": {"features": sea_meta},
    "provinces": {},
}
main_path = os.path.join(map_dir, "china-cities.bin")
sea_path = os.path.join(map_dir, "south-sea.bin")
prov_path = os.path.join(map_dir, "provinces.bin")
meta_path = os.path.join(map_dir, "maps.meta.json")
with open(main_path, "wb") as fh:
    fh.write(main_bin)
with open(sea_path, "wb") as fh:
    fh.write(sea_bin)
with open(prov_path, "wb") as fh:
    fh.write(prov_bin)
with open(meta_path, "w", encoding="utf-8") as fh:
    json.dump(maps_meta, fh, ensure_ascii=False, separators=(",", ":"))

sea_union = unary_union([geom_by_name[f["properties"]["name"]] for f in sea_features])
sb = sea_union.bounds
south_sea_aspect = (sb[2] - sb[0]) / (sb[3] - sb[1])
print(f"  map main features={len(main_meta)} (data={sum(f['properties']['hasData'] for f in main_features)}), "
      f"bin={os.path.getsize(main_path)/1024:.0f} KB, meta={os.path.getsize(meta_path)/1024:.0f} KB")
print(f"  map south-sea features={len(sea_meta)}, bin={os.path.getsize(sea_path)/1024:.0f} KB, aspect={south_sea_aspect:.3f}")
print(f"  map province rings={len(prov_rings_coords)}, bin={os.path.getsize(prov_path)/1024:.0f} KB")

# --------------------------------------------------------------------------
# 4. meta.json
# --------------------------------------------------------------------------
city_list = []
for _, r in city_master.iterrows():
    cm = city_meta[r["dq_name"]]
    city_list.append(
        {
            "id": int(r["city"]),
            "name": r["dq_name"],
            "prov": r["prov"],
            "zone": r["zone"],
            "lon": cm["lon"],
            "lat": cm["lat"],
            "x": cm["x"],
            "y": cm["y"],
        }
    )

meta = {
    "title": "中国产业大地图",
    "years": years,
    "cities": city_list,
    "inds2": [{"code": int(r["ind"]), "name": r["ind_name"]} for _, r in inds2.iterrows()],
    "inds4": [
        {"code": int(r["hylb"]), "name": r["hyly_name"], "ind": int(r["ind"])} for _, r in inds4.iterrows()
    ],
    "zones": ["环渤海", "长三角", "珠三角", "中西部"],
    "map": {
        "projection": "Albers equal-area conic on WGS84 (lon_0=105E, lat_1=25N, lat_2=47N)",
        "datum": "WGS84",
        "southSeaAspect": round(float(south_sea_aspect), 4),
    },
    "notes": {
        "period": "1998–2012",
        "cityCount": nc,
        "industry2Count": len(ind2_codes),
        "industry4Count": len(hylb_codes),
        "nameFix": {"2230": "原表行业名称为 #N/A / 空值，按分类代码补为「纸制品业」"},
        "zeroValueNote": "产值 0 表示当年该城市该行业产值为 0；若某行业某年全国产值合计为 0，则各城市份额均记为 0%。",
    },
}
with open(os.path.join(OUT, "meta.json"), "w", encoding="utf-8") as fh:
    json.dump(meta, fh, ensure_ascii=False, separators=(",", ":"))

# --- total industrial output share -> total.bin ---
with open(os.path.join(OUT, "total.bin"), "wb") as fh:
    fh.write(encode_share_grid(total_grid))

# --- 2-digit industries: per-industry binaries (lazy loaded) + HHI summary ---
ind2_hhi = {}
for code in ind2_codes:
    grid = ind2_shares[str(code)]
    with open(os.path.join(OUT, "ind2", f"{code}.bin"), "wb") as fh:
        fh.write(encode_share_grid(grid))
    ind2_hhi[str(code)] = [
        int(round(sum(float(v) * float(v) for v in row))) for row in grid
    ]
with open(os.path.join(OUT, "ind2_hhi.json"), "w", encoding="utf-8") as fh:
    json.dump(ind2_hhi, fh, separators=(",", ":"))

# --- 4-digit industries: per-industry binaries (lazy loaded) ---
for code in hylb_codes:
    with open(os.path.join(OUT, "ind4", f"{code}.bin"), "wb") as fh:
        fh.write(encode_share_grid(ind4_grids[code]))

# --- city top-6 4-digit industries: per-year binaries (lazy loaded) ---
for yi, y in enumerate(years):
    with open(os.path.join(OUT, "city_top", f"{y}.bin"), "wb") as fh:
        fh.write(encode_city_top_year(city_top[yi]))

# --------------------------------------------------------------------------
# 5. Report
# --------------------------------------------------------------------------
def dirsize(p):
    return sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(p) for f in fs)


print("Done.")
print(f"  total.bin        {os.path.getsize(os.path.join(OUT,'total.bin'))/1024:.1f} KB")
print(f"  ind2/ dir        {dirsize(os.path.join(OUT,'ind2'))/1024:.0f} KB ({len(ind2_codes)} files)")
print(f"  ind2_hhi.json    {os.path.getsize(os.path.join(OUT,'ind2_hhi.json'))/1024:.1f} KB")
print(f"  city_top/ dir    {dirsize(os.path.join(OUT,'city_top'))/1024:.0f} KB ({ny} files)")
print(f"  ind4/ dir        {dirsize(os.path.join(OUT,'ind4'))/1024/1024:.2f} MB ({len(hylb_codes)} files)")
print(f"  map/ dir         {dirsize(os.path.join(OUT,'map'))/1024:.0f} KB")
print(f"  data dir         {dirsize(OUT)/1024/1024:.2f} MB")
