"""Check the standalone export and published file verification offline."""
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import shared


class SharedToolsTest(unittest.TestCase):
    def test_export_and_drift(self):
        with TemporaryDirectory() as folder:
            target = Path(folder)
            index = target / 'index.json'
            index.write_text('standalone')
            shared.export_tools(target)
            self.assertEqual(index.read_text(), 'standalone')
            rows = []
            for name in shared.FILES:
                self.assertEqual((target / name).read_bytes(), (shared.HERE / name).read_bytes())
                blob = subprocess.check_output(['git', 'hash-object', str(target / name)], text=True)
                rows.append(dict(name=name, type='file', sha=blob.strip()))

        run = subprocess.check_output

        def read(args, **kwargs):
            return json.dumps(rows) if args[0] == 'gh' else run(args, **kwargs)

        with patch('subprocess.check_output', side_effect=read):
            shared.check_published()
            rows[0]['sha'] = 'changed'
            rows.pop()
            with self.assertRaisesRegex(SystemExit, 'activity.py, test_activity.py'):
                shared.check_published()
