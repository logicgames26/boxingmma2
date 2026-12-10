#!/usr/bin/env python3
"""Fetch the Meshy AI GLB assets referenced by assets/manifest.json from Google Drive.

The GLB files are intentionally NOT committed to git (they total ~1.9 GB and one
file exceeds GitHub's 100 MB hard limit). Run this script once after cloning to
populate assets/models/.

Usage:
  python3 scripts/fetch_assets.py [--only rigged] [--list]

Requirements: requests (pip install requests). No Google API key is needed IF
the Drive files are shared as "anyone with the link"; otherwise you have two
options:
  1. Run this script while logged into Google in your browser -- it uses the
     plain download endpoints and will fail with a clear message per file.
  2. Download the files manually from the links in assets/manifest.json
     (or ASSETS.md) and place them at the paths shown.

Options:
  --only rigged|generate|hires|remesh|arenas   restrict what is fetched
  --list                                       just print the plan
"""
import argparse
import json
import os
import sys
import urllib.parse

try:
    import requests
except ImportError:
    sys.exit("Please `pip install requests` first.")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "assets", "manifest.json")
MODELS = os.path.join(ROOT, "assets", "models")

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def load_plan(only):
    with open(MANIFEST, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    plan = []
    for f in manifest["fighters"]:
        for vk, v in f["variants"].items():
            if only in (None, "rigged") and vk == "rigged":
                plan.append(v)
            elif only == "generate" and vk == "generate":
                plan.append(v)
            elif only == "hires" and vk == "hires":
                plan.append(v)
            elif only == "remesh" and vk == "remesh":
                plan.append(v)
    for a in manifest["arenas"]:
        if only in (None, "arenas", "hires"):
            for v in a["variants"].values():
                plan.append(v)
    seen, out = set(), []
    for v in plan:
        if v["file"] not in seen:
            seen.add(v["file"])
            out.append(v)
    return out


def fetch(item):
    """Download one Drive file by id to its manifest path. Returns (ok, message)."""
    dest = os.path.join(MODELS, item["file"])
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) == item["size"]:
        return True, f"already present ({item['size']/1048576:.1f} MB)"
    fid = item["driveId"]
    # 1) direct usercontent endpoint
    url = "https://drive.usercontent.google.com/download?" + urllib.parse.urlencode(
        {"id": fid, "export": "download", "confirm": "t"})
    try:
        with requests.get(url, stream=True, timeout=600, headers={"User-Agent": UA}) as r:
            ct = r.headers.get("content-type", "")
            if r.status_code == 200 and "text/html" not in ct:
                return _write(r, dest, item)
            # 2) classic uc endpoint with confirm token dance
            url2 = "https://drive.google.com/uc?export=download&id=" + fid
            s = requests.Session()
            s.headers["User-Agent"] = UA
            r2 = s.get(url2, stream=True, timeout=60)
            ct2 = r2.headers.get("content-type", "")
            if r2.status_code == 200 and "text/html" not in ct2:
                return _write(r2, dest, item)
            if "accounts.google.com" in (r.url or "") or "accounts.google.com" in (r2.url or "") \
                    or "text/html" in ct or "text/html" in ct2:
                return False, (
                    "Google requires sign-in for this private file. Either make it "
                    "'anyone with the link' in Drive, or download it manually: "
                    f"https://drive.google.com/file/d/{fid}/view -> save as {dest}")
            return False, f"HTTP {r.status_code} for {fid}"
    except requests.RequestException as e:
        return False, f"network error: {e}"


def _write(stream, dest, item):
    tmp = dest + ".part"
    got = 0
    with open(tmp, "wb") as fh:
        for chunk in stream.iter_content(1 << 20):
            fh.write(chunk)
            got += len(chunk)
    if os.path.getsize(tmp) != item["size"]:
        os.remove(tmp)
        return False, f"size mismatch for {item['file']}: got {got}, want {item['size']}"
    os.replace(tmp, dest)
    return True, f"downloaded {got/1048576:.1f} MB"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["rigged", "generate", "hires", "remesh", "arenas"])
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()
    plan = load_plan(args.only)
    total = sum(v["size"] for v in plan) / 1048576
    print(f"{len(plan)} files, {total:.0f} MB total")
    if args.list:
        for v in plan:
            print(f"  {v['file']:48s} {v['size']/1048576:7.1f} MB  drive:{v['driveId']}")
        return
    ok = 0
    for v in plan:
        good, msg = fetch(v)
        print(("OK  " if good else "FAIL ") + f"{v['file']:48s} {msg}")
        ok += good
    print(f"{ok}/{len(plan)} done. Files land under assets/models/.")
    if ok < len(plan):
        print("Missing files: the game still runs with built-in placeholder fighters.")


if __name__ == "__main__":
    main()
