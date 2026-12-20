# -*- coding: utf-8 -*-
"""
Download the GeoAtlas (Aliyun DataV) boundary files used by prepare_data.py.

Cache layout:
  scripts/cache/geo/<prov>.json             province -> its prefecture-level cities
  scripts/cache/geo/710000.json             Taiwan outline
  scripts/cache/geo_dist/<city>.json        districts of Hefei/Wuhu/Ma'anshan/Jinan
                                            (used to rebuild 巢湖市 / 莱芜市, 1998-2012 units)
  scripts/cache/geo_dist/<muni>_outline.json   municipality outlines
  scripts/cache/geo_dist/100000_full.json   national file (Taiwan / HK / Macau / South China Sea)
"""
import os
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEO = os.path.join(ROOT, "scripts", "cache", "geo")
GEODIST = os.path.join(ROOT, "scripts", "cache", "geo_dist")
BASE = "https://geo.datav.aliyun.com/areas_v3/bound/"

PROVINCES = [
    "130000", "140000", "150000", "210000", "220000", "230000", "320000", "330000",
    "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000",
    "450000", "460000", "510000", "520000", "530000", "540000", "610000", "620000",
    "630000", "640000", "650000",
]
DISTRICT_PARENTS = ["340100", "340200", "340500", "370100"]
MUNICIPALITIES = ["110000", "120000", "310000", "500000"]


def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    data = urllib.request.urlopen(req, timeout=40).read()
    with open(path, "wb") as fh:
        fh.write(data)
    print("saved", os.path.relpath(path, ROOT), len(data), "bytes")
    time.sleep(0.15)


def main():
    # province -> cities
    for p in PROVINCES:
        fetch(f"{BASE}{p}_full.json", os.path.join(GEO, f"{p}.json"))
    # Taiwan outline (no _full file)
    fetch(f"{BASE}710000.json", os.path.join(GEO, "710000.json"))
    # district-level files for rebuilding historical units
    for p in DISTRICT_PARENTS:
        fetch(f"{BASE}{p}_full.json", os.path.join(GEODIST, f"{p}.json"))
    # municipality outlines
    for p in MUNICIPALITIES:
        fetch(f"{BASE}{p}.json", os.path.join(GEODIST, f"{p}_outline.json"))
    # national file: provinces incl. Taiwan / HK / Macau + South China Sea islands
    fetch(f"{BASE}100000_full.json", os.path.join(GEODIST, "100000_full.json"))
    print("Geo cache ready.")


if __name__ == "__main__":
    main()
