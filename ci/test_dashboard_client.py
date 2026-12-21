"""Prevent stale browser bindings from drifting from the checked-in API."""
import unittest

import yaml

from dashboard_client import OUTPUT, ROOT, generate


class DashboardClientTest(unittest.TestCase):
    def test_generated_contract(self):
        doc = yaml.safe_load((ROOT / "api/nephos-api.yaml").read_text())
        self.assertEqual(OUTPUT.read_text(), generate(doc), "Run python3 ci/dashboard_client.py")
