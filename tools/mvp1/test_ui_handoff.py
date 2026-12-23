"""Keep the published screen briefs and operation lookup usable in a single checkout."""
from collections import defaultdict
from pathlib import Path
import unittest

from tasks import body, cards, screens, spec


ROOT = Path(__file__).resolve().parents[2]


class DashboardHandoff(unittest.TestCase):
    def test_screen_briefs(self):
        pages = {p.stem: p.read_text() for p in (ROOT / "docs/mvp1").glob("*/U*.md")}
        seen = []
        for key, card in cards.items():
            if not card["group"].startswith("U"):
                continue
            with self.subTest(task=key):
                seen.append(key.split("-", 1)[1])
                brief = body(key).strip()
                self.assertIn("docs/design/ux/README.md", brief)
                self.assertIn(brief, pages[card["group"]], "Run python3 tools/mvp1/render.py")
        self.assertCountEqual(seen, screens)

    def test_operation_lookup(self):
        expected = defaultdict(set)
        for route in spec["paths"].values():
            for op in route.values():
                for code in op.get("x-ui", []):
                    expected[code].add(op["operationId"])
        inventory = (ROOT / "docs/design/ux/inventory.md").read_text()
        seen = []
        for line in inventory.splitlines():
            if " | " not in line or line.startswith("Reference |"):
                continue
            label, case, _, calls, _, _, _ = line.split(" | ")
            code = label.lstrip("[").split("]")[0].split()[0]
            seen.append(code)
            self.assertTrue(case)
            self.assertEqual(set() if calls == "—" else set(calls.split(", ")), expected[code], code)
        self.assertEqual(len(seen), len(set(seen)))
        self.assertTrue(set(screens) <= set(seen))
        self.assertTrue(set(expected) <= set(seen))
