#!/usr/bin/env python3
"""Download southern-China province outlines and Natural Earth rivers/lakes,
simplify them, and write js/geo.js. Needs network once; the site itself does not.
"""
import json
import math
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "js" / "geo.js"
sys.setrecursionlimit(20000)

PROVINCES = [
    110000, 120000, 130000, 140000, 150000,
    310000, 320000, 330000, 340000, 350000, 360000,
    420000, 430000, 440000, 450000, 460000,
    500000, 510000, 520000, 530000,
    810000, 820000,
]

RIVER_ZH = {
    "Chang Jiang": "长江",
    "Yangtze": "长江",
    "Jinsha": "金沙江",
    "Xi": "西江",
    "Xun": "浔江",
    "Quan": "黔江",
    "Hongshui": "红水河",
    "Nanpan": "南盘江",
    "Gan": "赣江",
    "Han": "汉江",
    "Yuan": "沅江",
    "Min": "岷江",
    "Lancang": "澜沧江",
    "Nu": "怒江",
    "Hong": "红河",
    "Huang": "黄河",
    "Huang He": "黄河",
    "Yellow": "黄河",
    "Hailar": "海拉尔河",
    "Xiliao": "西辽河",
    "Liao": "辽河",
}
MAJOR = {"长江", "金沙江", "西江", "浔江", "红水河", "南盘江", "黄河"}
LAKE_ZH = {
    "Dongting": "洞庭湖",
    "Poyang": "鄱阳湖",
    "Tai": "太湖",
    "Chao": "巢湖",
    "Dian": "滇池",
    "Erhai": "洱海",
    "Hongze": "洪泽湖",
    "Hulun": "呼伦湖",
    "Dalai": "达赉湖",
}

BBOX = (97.0, 16.5, 127.2, 53.8)  # west, south, east, north — south China plus all of North China


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "SouthRainSimulator/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def perp(p, a, b):
    (ax, ay), (bx, by), (px, py) = a, b, p
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    end = len(pts) - 1
    idx, dmax = 0, -1.0
    a, b = pts[0], pts[end]
    for i in range(1, end):
        d = perp(pts[i], a, b)
        if d > dmax:
            idx, dmax = i, d
    if dmax > eps:
        left = rdp(pts[: idx + 1], eps)
        right = rdp(pts[idx:], eps)
        return left[:-1] + right
    return [a, b]


def clean_ring(pts, eps, closed):
    out = []
    for p in pts:
        if not out or abs(p[0] - out[-1][0]) > 1e-7 or abs(p[1] - out[-1][1]) > 1e-7:
            out.append(p)
    if len(out) < 2:
        return []
    simp = rdp(out, eps)
    simp = [[round(x, 3), round(y, 3)] for x, y in simp]
    dedup = []
    for p in simp:
        if not dedup or p != dedup[-1]:
            dedup.append(p)
    if closed and len(dedup) >= 3 and dedup[0] != dedup[-1]:
        dedup.append(dedup[0])
    return dedup


def walk(coords, eps, closed_leaf):
    if not coords:
        return coords
    if isinstance(coords[0][0], (int, float)):
        return clean_ring(coords, eps, closed_leaf)
    return [walk(c, eps, closed_leaf) for c in coords]


def drop_empty(coords):
    if not coords:
        return []
    if isinstance(coords[0][0], (int, float)):
        return coords
    kept = [drop_empty(c) for c in coords]
    return [c for c in kept if c]


def point_count(coords):
    if not coords:
        return 0
    if isinstance(coords[0][0], (int, float)):
        return len(coords)
    return sum(point_count(c) for c in coords)


def centroid_of(coords):
    pts = []

    def rec(c):
        if not c:
            return
        if isinstance(c[0][0], (int, float)):
            pts.extend(c)
        else:
            for x in c:
                rec(x)

    rec(coords)
    if not pts:
        return None
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


def in_bbox(lon, lat, box=BBOX, pad=0.0):
    return box[0] - pad <= lon <= box[2] + pad and box[1] - pad <= lat <= box[3] + pad


def clip_line(coords):
    """Split a line into pieces that stay inside the bbox."""
    west, south, east, north = BBOX
    pieces, cur = [], []
    for lon, lat in coords:
        ok = west <= lon <= east and south <= lat <= north
        if ok:
            cur.append([lon, lat])
        elif cur:
            pieces.append(cur)
            cur = []
    if cur:
        pieces.append(cur)
    return [p for p in pieces if len(p) >= 2]


def closest_point(coords, target):
    best, bd = None, 1e9

    def rec(c):
        nonlocal best, bd
        if not c:
            return
        if isinstance(c[0][0], (int, float)):
            for lon, lat in c:
                d = (lon - target[0]) ** 2 + (lat - target[1]) ** 2
                if d < bd:
                    bd, best = d, (lon, lat)
        else:
            for x in c:
                rec(x)

    rec(coords)
    return best, math.sqrt(bd)


def main():
    features = []
    for code in PROVINCES:
        url = f"https://geo.datav.aliyun.com/areas_v3/bound/{code}.json"
        print("province", code)
        data = fetch(url)
        for feat in data["features"]:
            geom = feat["geometry"]
            closed = geom["type"] in ("Polygon", "MultiPolygon")
            coords = drop_empty(walk(geom["coordinates"], 0.018, closed))
            if not coords:
                continue
            name = feat["properties"].get("name") or str(code)
            features.append({
                "type": "Feature",
                "properties": {"name": name, "adcode": code, "kind": "province"},
                "geometry": {"type": geom["type"], "coordinates": coords},
            })
            print(" ", name, geom["type"], point_count(coords))

    rivers = fetch(
        "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_rivers_lake_centerlines.geojson"
    )
    river_features = []
    for feat in rivers["features"]:
        prop = feat["properties"]
        if prop.get("featurecla") != "River":
            continue
        name_en = prop.get("name") or ""
        zh = RIVER_ZH.get(name_en)
        if not zh:
            continue
        geom = feat["geometry"]
        coords = geom["coordinates"]
        if geom["type"] == "LineString":
            parts = clip_line(coords)
        else:
            parts = []
            for line in coords:
                parts.extend(clip_line(line))
        for part in parts:
            simp = clean_ring(part, 0.03, False)
            if len(simp) < 2:
                continue
            cen = centroid_of(simp)
            if name_en == "Han" and cen and not (104 <= cen[0] <= 116 and 29 <= cen[1] <= 34):
                print(" skip Han outside Yangtze basin", cen)
                continue
            if name_en == "Min" and cen and not (102 <= cen[0] <= 106 and 28 <= cen[1] <= 33):
                print(" skip Min outside Sichuan", cen)
                continue
            if name_en == "Hong" and cen and not (100 <= cen[0] <= 106 and 21 <= cen[1] <= 26):
                print(" skip Hong outside Yunnan", cen)
                continue
            river_features.append({
                "type": "Feature",
                "properties": {"name": zh, "major": zh in MAJOR, "kind": "river"},
                "geometry": {"type": "LineString", "coordinates": simp},
            })
            print(" river", zh, len(simp), "cen", None if not cen else (round(cen[0], 2), round(cen[1], 2)))

    # Merge duplicate Yangtze-named lines; keep all pieces but labels are separate.
    lakes_raw = fetch(
        "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_lakes.geojson"
    )
    lake_features = []
    for feat in lakes_raw["features"]:
        prop = feat["properties"]
        full = prop.get("name") or ""
        if not full.strip():
            continue
        zh = None
        for key, label in LAKE_ZH.items():
            if key.lower() in full.lower():
                zh = label
                break
        if not zh:
            continue
        geom = feat["geometry"]
        coords = drop_empty(walk(geom["coordinates"], 0.02, True))
        cen = centroid_of(coords)
        if not cen or not in_bbox(*cen, pad=1):
            print(" skip lake outside", full, cen)
            continue
        lake_features.append({
            "type": "Feature",
            "properties": {"name": zh, "kind": "lake"},
            "geometry": {"type": geom["type"], "coordinates": coords},
        })
        print(" lake", zh, cen)

    labels = []
    wanted = {
        "长江": (112.6, 30.15),
        "金沙江": (101.5, 27.4),
        "西江": (111.6, 23.45),
        "南盘江": (104.8, 24.6),
        "红水河": (108.2, 24.4),
        "赣江": (115.5, 28.2),
        "汉江": (112.2, 31.6),
        "沅江": (111.0, 28.2),
        "岷江": (103.8, 29.6),
        "澜沧江": (100.8, 24.5),
        "黄河": (110.5, 35.2),
        "海拉尔河": (119.3, 49.3),
        "西辽河": (122.2, 43.6),
    }
    for name, target in wanted.items():
        best, bd = None, 1e9
        for feat in river_features:
            if feat["properties"]["name"] != name:
                continue
            pt, d = closest_point(feat["geometry"]["coordinates"], target)
            if pt and d < bd:
                best, bd = pt, d
        if best and bd < 2.2:
            labels.append({"name": name, "lon": round(best[0], 2), "lat": round(best[1], 2)})
            print(" label", name, labels[-1], "d", round(bd, 2))
        else:
            print(" no label", name, bd)
    # Pearl River mouth is the Xi's lower end; add an explicit 珠江 label if Xi reaches the delta.
    xi_pt, xi_d = None, 1e9
    for feat in river_features:
        if feat["properties"]["name"] != "西江":
            continue
        pt, d = closest_point(feat["geometry"]["coordinates"], (113.1, 23.05))
        if pt and d < xi_d:
            xi_pt, xi_d = pt, d
    if xi_pt and xi_d < 1.6:
        labels.append({"name": "珠江", "lon": round(xi_pt[0], 2), "lat": round(xi_pt[1], 2)})
        print(" label 珠江", labels[-1], "d", round(xi_d, 2))

    for feat in lake_features:
        cen = centroid_of(feat["geometry"]["coordinates"])
        if cen:
            labels.append({"name": feat["properties"]["name"], "lon": round(cen[0], 2), "lat": round(cen[1], 2), "lake": True})
    have_lakes = {item["name"] for item in labels}
    for name, lon, lat in (("洞庭湖", 112.98, 29.18), ("滇池", 102.66, 24.83), ("洱海", 100.18, 25.78)):
        if name not in have_lakes:
            labels.append({"name": name, "lon": lon, "lat": lat, "lake": True})

    collection = {
        "provinces": {"type": "FeatureCollection", "features": features},
        "rivers": {"type": "FeatureCollection", "features": river_features},
        "lakes": {"type": "FeatureCollection", "features": lake_features},
        "labels": labels,
    }
    text = "/* Generated by tools/build_geo.py — province outlines: DataV GeoAtlas; rivers/lakes: Natural Earth 1:50m (public domain). Simplified for display. */\n"
    text += "const SOUTH_GEO = "
    text += json.dumps(collection, ensure_ascii=False, separators=(",", ":"))
    text += ";\n"
    OUT.write_text(text, encoding="utf-8")
    print("wrote", OUT, "bytes", OUT.stat().st_size)


if __name__ == "__main__":
    main()
