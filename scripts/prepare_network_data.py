# -*- coding: utf-8 -*-
"""
Convert the standalone city-industry-network site data
(D:/industrial_development_in_cities/publish/data/data.js) into lazy-loaded
binary assets under site/public/data/network/.

Outputs:
  meta.json          years, industries(416), cities(336), domCnt, topCode, qMax, phi meta, cx scale
  pairs.bin          industry pair list (NPR1, delta varints; ~84k pairs)
  mask.bin           dominant-industry bitmask (15 * 336 * 416 bits)
  rca/<year>.bin     quantised RCA bytes per year (336 * 416)
  phi/<year>.bin     fUint16 relatedness matrix per year (84,318 pairs)
  layout/<year>.bin  precomputed SMACOF 2-D layout per year (416 * 2 Float32)
  cx_city.bin        city economic complexity Float32 (15 * 336)
  cx_prod.bin        industry technical complexity Float32 (15 * 416)
"""
import base64
import json
import os
import shutil
import time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get("NETWORK_DATA_JS", r"D:/industrial_development_in_cities/publish/data/data.js")
OUT = os.path.join(ROOT, "site", "public", "data", "network")
os.makedirs(OUT, exist_ok=True)
for sub in ("rca", "phi", "layout"):
    shutil.rmtree(os.path.join(OUT, sub), ignore_errors=True)
    os.makedirs(os.path.join(OUT, sub), exist_ok=True)


def write_varint(out: bytearray, v: int) -> None:
    while True:
        b = v & 0x7F
        v >>= 7
        if v:
            out.append(b | 0x80)
        else:
            out.append(b)
            break


print("Loading source data.js ...")
raw = open(SRC, encoding="utf-8").read()
assert raw.startswith("window.DATA=")
D = json.loads(raw[len("window.DATA="):].rstrip().rstrip(";"))

NY = len(D["years"])
NI = len(D["industries"])
NC = len(D["cities"])
assert (NY, NI, NC) == (15, 416, 336), (NY, NI, NC)
print(f"  years={NY}, industries={NI}, cities={NC}")

# ---------------------------------------------------------------- meta
meta = {
    "years": D["years"],
    "industries": D["industries"],
    "cities": D["cities"],
    "domCnt": D["domCnt"],
    "topCode": D["topCode"],
    "qMax": D["qMax"],
    "phi": {"floor": D["phi"]["floor"], "max": D["phi"]["max"], "n": D["phi"]["n"]},
    "edgeStats": D["edgeStats"],
    "missingNames": D["missingNames"],
    "cxCityScale": D["cxCity"]["scale"],
}
with open(os.path.join(OUT, "meta.json"), "w", encoding="utf-8") as fh:
    json.dump(meta, fh, ensure_ascii=False, separators=(",", ":"))
print(f"  meta.json {os.path.getsize(os.path.join(OUT,'meta.json'))/1024:.1f} KB")

# ---------------------------------------------------------------- pairs
pi = np.frombuffer(base64.b64decode(D["phi"]["pi"]), dtype="<u2")
pj = np.frombuffer(base64.b64decode(D["phi"]["pj"]), dtype="<u2")
PN = int(D["phi"]["n"])
assert len(pi) == PN and len(pj) == PN
buf = bytearray(b"NPR1")
write_varint(buf, PN)
prev_i = prev_j = 0
for k in range(PN):
    i = int(pi[k])
    j = int(pj[k])
    if k == 0:
        write_varint(buf, i)
        write_varint(buf, j)
    else:
        if i == prev_i:
            write_varint(buf, 0)
            write_varint(buf, j - prev_j)
        else:
            write_varint(buf, i - prev_i)
            write_varint(buf, j)
    prev_i, prev_j = i, j
with open(os.path.join(OUT, "pairs.bin"), "wb") as fh:
    fh.write(buf)
print(f"  pairs.bin {len(buf)/1024:.1f} KB ({PN} pairs)")
del buf

# ---------------------------------------------------------------- mask / rca / cx
mask = base64.b64decode(D["maskB64"])
rca = base64.b64decode(D["rcaB64"])
assert len(mask) == NY * NC * NI // 8, len(mask)
assert len(rca) == NY * NC * NI, len(rca)
with open(os.path.join(OUT, "mask.bin"), "wb") as fh:
    fh.write(mask)
per_year = NC * NI
for yi, y in enumerate(D["years"]):
    with open(os.path.join(OUT, "rca", f"{y}.bin"), "wb") as fh:
        fh.write(rca[yi * per_year:(yi + 1) * per_year])
print(f"  mask.bin {len(mask)/1024:.0f} KB; rca/*.bin {NY} files x {per_year/1024:.0f} KB")

cx_city = base64.b64decode(D["cxCity"]["b64"])
cx_prod = base64.b64decode(D["cxProd"]["b64"])
assert len(cx_city) == NY * NC * 4 and len(cx_prod) == NY * NI * 4
with open(os.path.join(OUT, "cx_city.bin"), "wb") as fh:
    fh.write(cx_city)
with open(os.path.join(OUT, "cx_prod.bin"), "wb") as fh:
    fh.write(cx_prod)
print(f"  cx_city.bin {len(cx_city)/1024:.1f} KB; cx_prod.bin {len(cx_prod)/1024:.1f} KB")

# ---------------------------------------------------------------- phi per year
phi = np.frombuffer(base64.b64decode(D["phi"]["b64"]), dtype="<u2").reshape(NY, PN)
for yi, y in enumerate(D["years"]):
    with open(os.path.join(OUT, "phi", f"{y}.bin"), "wb") as fh:
        fh.write(phi[yi].astype("<u2", copy=False).tobytes())
print(f"  phi/*.bin {NY} files x {PN*2/1024:.1f} KB")

# ---------------------------------------------------------------- layouts (SMACOF)
PHI_MAX = float(D["phi"]["max"])
PHI_FLOOR = float(D["phi"]["floor"])
A_PHI, D_MIN, D_MAX = 12.0, 16.0, 220.0
IU = np.triu_indices(NI, 1)


def layout_for(yi: int):
    vals = phi[yi].astype(np.float64) * (PHI_MAX / 65535.0)
    d = A_PHI / np.maximum(vals, PHI_FLOOR)
    d = np.clip(d, D_MIN, D_MAX)
    M = np.full((NI, NI), D_MAX, dtype=np.float64)
    M[pi, pj] = d
    M[pj, pi] = d
    best_x = best_y = None
    best_s = float("inf")
    for seed in (7919, 15838, 23757, 31676):
        state = seed
        ax = np.empty(NI)
        ay = np.empty(NI)
        for i in range(NI):
            state = (state * 1664525 + 1013904223) % 4294967296
            a = (state / 4294967296.0) * 6.28318
            state = (state * 1664525 + 1013904223) % 4294967296
            m = 400.0 * np.sqrt(state / 4294967296.0)
            ax[i] = m * np.cos(a)
            ay[i] = m * np.sin(a)
        x, y = ax, ay
        for _ in range(200):
            dx = x[:, None] - x[None, :]
            dy = y[:, None] - y[None, :]
            dd = np.sqrt(dx * dx + dy * dy)
            np.fill_diagonal(dd, 1.0)
            mm = M / dd
            np.fill_diagonal(mm, 0.0)
            x = (x[None, :] + dx * mm).sum(axis=1) / (NI - 1)
            y = (y[None, :] + dy * mm).sum(axis=1) / (NI - 1)
        dx = x[:, None] - x[None, :]
        dy = y[:, None] - y[None, :]
        dist = np.sqrt(dx * dx + dy * dy)
        e = dist[IU] - M[IU]
        stress = float((e * e).sum() / (M[IU] * M[IU]).sum())
        if stress < best_s:
            best_s = stress
            best_x, best_y = x.copy(), y.copy()
    return best_x, best_y, best_s


print("Computing SMACOF layouts for 15 years (this takes a minute) ...")
t0 = time.time()
for yi, y in enumerate(D["years"]):
    bx, by, stress = layout_for(yi)
    arr = np.empty((NI, 2), dtype="<f4")
    arr[:, 0] = bx
    arr[:, 1] = by
    with open(os.path.join(OUT, "layout", f"{y}.bin"), "wb") as fh:
        fh.write(arr.tobytes())
    print(f"  layout {y}: stress={stress:.4f}  ({time.time()-t0:.1f}s)")
print("Done.")
