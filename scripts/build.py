#!/usr/bin/env python3
"""Build the GitHub Pages site and copy static browser assets."""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
ASSETS = ROOT / "docs" / "assets"
VERSION_FILE = ROOT / "VERSION"


def main() -> None:
    version = VERSION_FILE.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise SystemExit("Build failed: VERSION must use MAJOR.MINOR.PATCH")

    html = (WEB / "template.html").read_text(encoding="utf-8")
    html = html.replace("__APP_VERSION__", version)
    if "__APP_VERSION__" in html:
        raise SystemExit("Build failed: unresolved application version marker")
    if "/*" in html:
        raise SystemExit("Build failed: unresolved template marker")
    if "<title>RE:MARKET" not in html or 'id="cards"' not in html:
        raise SystemExit("Build failed: expected application markup is missing")

    ASSETS.mkdir(parents=True, exist_ok=True)
    for filename in ("style.css", "engine.js", "app.js", "experiment.js", "analysis.js", "gold.js", "stats.js", "decision.js", "ui.js"):
        shutil.copyfile(WEB / filename, ASSETS / filename)

    products = json.loads((ROOT / "data/demo-products.json").read_text(encoding="utf-8"))
    products_js = "window.REMARKET_PRODUCTS = " + json.dumps(products, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c") + ";\n"
    (ASSETS / "products.js").write_text(products_js, encoding="utf-8")

    queries = json.loads((ROOT / "data/demo-queries.json").read_text(encoding="utf-8"))
    queries_js = "window.REMARKET_QUERIES = " + json.dumps(queries, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c") + ";\n"
    (ASSETS / "queries.js").write_text(queries_js, encoding="utf-8")

    destination = ROOT / "docs/index.html"
    destination.write_text(html, encoding="utf-8")
    print(f"Built {destination.relative_to(ROOT)}")
    print(f"Copied browser assets to {ASSETS.relative_to(ROOT)}")

    root_redirect = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"0;url=./docs/\"><link rel=\"canonical\" href=\"./docs/\"><title>RE:MARKET</title></head><body><a href=\"./docs/\">Open RE:MARKET</a></body></html>\n"
    (ROOT / "index.html").write_text(root_redirect, encoding="utf-8")
    print("Updated root redirect index.html")


if __name__ == "__main__":
    main()
