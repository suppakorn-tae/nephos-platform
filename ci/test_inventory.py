"""Check extraction of the MVP 1 operation coverage inventory."""
import copy
from pathlib import Path
import unittest

import yaml

from inventory import mvp1_operations


class InventoryTest(unittest.TestCase):
    def test_operations(self):
        doc = yaml.safe_load((Path(__file__).resolve().parents[1] / 'api/nephos-api.yaml').read_text())
        inventory = mvp1_operations(doc)
        expected = [op['operationId'] for path in doc['paths'].values()
                    for op in path.values() if op['x-mvp'] == 1]
        self.assertEqual(len(expected), 193)
        self.assertEqual(len(set(expected)), len(expected))
        self.assertEqual(set(inventory), set(expected))
        self.assertIn('listNodeWorkloads', inventory)
        self.assertIn('listNodeVolumes', inventory)
        with self.assertRaises(KeyError):
            inventory['unknownOperation']
        later = next(op['operationId'] for path in doc['paths'].values()
                     for op in path.values() if op['x-mvp'] != 1)
        with self.assertRaises(KeyError):
            inventory[later]

        duplicate = copy.deepcopy(doc)
        first_path = next(iter(duplicate['paths'].values()))
        first = next(iter(first_path.values()))
        duplicate['paths']['/duplicate'] = {'get': copy.deepcopy(first)}
        with self.assertRaisesRegex(ValueError, 'Duplicate operation ID'):
            mvp1_operations(duplicate)
