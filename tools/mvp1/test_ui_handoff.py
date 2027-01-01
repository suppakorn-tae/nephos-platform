"""Keep the published screen briefs and operation lookup usable in a single checkout."""
from collections import defaultdict
from pathlib import Path
import unittest

from tasks import followups, ancestors, api_owner, body, cards, groups, ops, releases, screens, spec
from ui_handoff import contexts, guidance, parent_sources


ROOT = Path(__file__).resolve().parents[2]


class DashboardHandoff(unittest.TestCase):
    def test_screen_briefs(self):
        pages = {p.stem: p.read_text() for p in (ROOT / "docs/mvp1").glob("*/U*.md")}
        seen = []
        for key, card in cards.items():
            if not card["group"].startswith("U"):
                continue
            with self.subTest(task=key):
                if key not in followups:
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

    def test_typed_sources_and_roles(self):
        self.assertEqual(contexts.keys(), screens.keys())
        self.assertTrue(guidance.keys() <= screens.keys())
        for name, codes in parent_sources.items():
            self.assertFalse(ops[name][2]['x-write'], name)
            self.assertTrue(set(codes.split()) <= screens.keys(), name)
        for key, card in cards.items():
            if not key.startswith('U'):
                continue
            code = followups.get(key, {}).get('screen', key.split('-')[1])
            work = card['work']
            with self.subTest(task=key):
                self.assertIn('**Inputs**', work)
                self.assertIn('typed props', work)
                self.assertTrue(code in guidance or '**Read sources**' in work or '**Parent data**' in work)
                for name, (_, _, op) in ops.items():
                    inherited = code in parent_sources.get(name, '').split()
                    if not inherited and code not in op['x-ui']:
                        continue
                    signature = f"`{name}` ({op['x-min-role']})"
                    line, = [line for line in work.splitlines() if signature in line]
                    if inherited:
                        self.assertIn('**Parent data**', line)
                    elif op['x-write']:
                        self.assertRegex(line, r'\*\*(Prior actions|Related actions|Action contracts)\*\*')
                    else:
                        self.assertRegex(line, r'\*\*(Read sources|On request)\*\*')
                    milestone = groups[api_owner[name]]['m']
                    if milestone > card['m']:
                        self.assertIn('deferred to ' + releases[milestone-1][0], line)

    def test_outcomes_and_confirmations(self):
        briefs = {key.split('-')[1]: c['work'] for key, c in cards.items() if key.startswith('U')}
        for code in ['G3', 'C3', 'C9', 'C10', 'C11', 'C29', 'C47', 'S10', 'S21', 'S33', 'S34', 'A4']:
            self.assertIn(code, guidance)
        for code in ['C9', 'C10', 'C11', 'C47', 'S33', 'S34', 'A4']:
            self.assertNotIn('**Action contracts**', briefs[code])
        self.assertIn('Problem.violations', briefs['C9'])
        self.assertIn('CreateResult.generated_private_key', briefs['C10'])
        self.assertIn('JoinToken.command', briefs['A4'])
        self.assertIn('DeleteOrbRequest.keep_volume_ids', briefs['C29'])
        self.assertIn('**Read sources** `getOperation`', briefs['C47'])
        self.assertIn('Replace opens S21', briefs['S10'])
        self.assertIn('Cancel returns to S10', briefs['S21'])
        self.assertIn('Failure opens S34', briefs['S33'])
        self.assertIn('Reconcile', briefs['S34'])

    def test_bulk_handlers_follow_the_milestone(self):
        for name in ('startOrb', 'stopOrb', 'restartOrb', 'deleteOrb', 'takeOrbSnapshot', 'setBackupPolicy'):
            self.assertIn('C3', ops[name][2]['x-ui'])
            handler = f'{api_owner[name]}-{name}-handler'
            self.assertEqual(handler in ancestors['I08-C3'], cards[handler]['m'] <= cards['I08-C3']['m'], name)
