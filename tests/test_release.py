import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.assets = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.append(attrs["id"])
        if tag == "script" and attrs.get("src"):
            self.assets.append(attrs["src"])
        if tag == "link" and attrs.get("href", "").startswith("./assets/"):
            self.assets.append(attrs["href"])


class ReleaseIntegrityTests(unittest.TestCase):
    def test_version_file_is_semver(self):
        version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
        self.assertRegex(version, r"^\d+\.\d+\.\d+$")

    def test_generated_page_matches_template_and_version(self):
        version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
        template = (ROOT / "web/template.html").read_text(encoding="utf-8")
        generated = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        self.assertIn("__APP_VERSION__", template)
        self.assertNotIn("__APP_VERSION__", generated)
        self.assertEqual(generated, template.replace("__APP_VERSION__", version))
        self.assertIn("v" + version, generated)

    def test_all_local_page_assets_exist(self):
        page = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        parser = PageParser()
        parser.feed(page)
        self.assertEqual(len(parser.ids), len(set(parser.ids)), "HTML IDs must be unique")
        self.assertGreater(len(parser.assets), 0)
        for asset in parser.assets:
            self.assertTrue(asset.startswith("./assets/"), asset)
            path = ROOT / "docs" / asset.split("?", 1)[0].removeprefix("./")
            self.assertTrue(path.is_file(), f"missing built asset: {asset}")

    def test_browser_sources_match_published_assets(self):
        names = (
            "style.css", "engine.js", "app.js", "experiment.js",
            "analysis.js", "gold.js", "stats.js", "decision.js", "ui.js"
        )
        for name in names:
            source = (ROOT / "web" / name).read_bytes()
            published = (ROOT / "docs/assets" / name).read_bytes()
            self.assertEqual(source, published, f"stale published asset: {name}")

    def test_demo_data_is_complete_and_consistent(self):
        products = json.loads((ROOT / "data/demo-products.json").read_text(encoding="utf-8"))
        queries = json.loads((ROOT / "data/demo-queries.json").read_text(encoding="utf-8"))
        self.assertEqual(len(products), 20)
        self.assertEqual(len(queries), 20)
        self.assertEqual(len({str(row["id"]) for row in products}), 20)
        self.assertEqual(len({row["id"] for row in queries}), 20)
        self.assertEqual({row["currency"] for row in products}, {"CNY"})
        for row in products:
            for key in ("id", "cat", "name", "price", "cond", "brand", "description", "risk", "currency"):
                self.assertIn(key, row)
        for row in queries:
            self.assertIn("query", row)
            self.assertIn("expected", row)


if __name__ == "__main__":
    unittest.main()
