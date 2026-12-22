"""Check invalid OpenAPI structure and invalid schemas independently."""
import unittest

from jsonschema import ValidationError
from contract import validate_openapi


class OpenAPI(unittest.TestCase):
    def test_missing_version(self):
        with self.assertRaises(ValidationError):
            validate_openapi({"openapi": "3.1.0", "info": {"title": "example"}, "paths": {}})

    def test_invalid_component(self):
        with self.assertRaises(ValidationError):
            validate_openapi({"openapi": "3.1.0", "info": {"title": "example", "version": "1"},
                              "components": {"schemas": {"Example": {"type": "bad"}}}})


class CpuSizing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import yaml
        from contract import API
        cls.components = yaml.safe_load((API / 'nephos-api.yaml').read_text())['components']

    def accepts(self, name, value):
        from jsonschema import Draft202012Validator
        schema = {'components': self.components, '$ref': f'#/components/schemas/{name}'}
        return Draft202012Validator(schema).is_valid(value)

    def test_overcommit_overrides(self):
        for schema, field in [('NodeUpdate', 'cpu_overcommit'), ('StoragePoolUpdate', 'disk_overcommit')]:
            for value in [None, 1, 1.25, 3, 0.99, 0, -1, '2', True]:
                with self.subTest(schema=schema, value=value):
                    self.assertEqual(self.accepts(schema, {field: value}), value in (None, 1, 1.25, 3) and value is not True)
            self.assertTrue(self.accepts(schema, {}))
            self.assertFalse(self.accepts(schema, {'effective_' + field: 2}))
        for preference in [{'leader_rank': 1}, {'preferred_control': False}]:
            self.assertTrue(self.accepts('NodeUpdate', preference))
            self.assertFalse(self.accepts('NodeUpdate', dict(preference, cpu_overcommit=None)))
        self.assertTrue(self.accepts('StoragePoolUpdate', {'disk_overcommit': 1.5, 'block_pct': 85}))

    def test_create(self):
        for kind, image in [('Orb', 'image_id'), ('Spark', 'image_id'), ('Cube', 'oci_image')]:
            for cpu in [0, 0.5, 1, 250, 1000, 1500, 256000, 256001]:
                with self.subTest(kind=kind, cpu=cpu):
                    request = {'name': 'web', image: '00000000-0000-7000-8000-000000000002',
                               'size': {'millivcpu': cpu, 'ram_mib': 512}}
                    valid = 1 <= cpu <= 256000 and (kind != 'Orb' or cpu % 1000 == 0)
                    self.assertEqual(self.accepts(kind + 'Create', request), valid)

    def test_orb_size_changes(self):
        for schema in ['ResizeRequest', 'RetryRequest']:
            with self.subTest(schema=schema):
                self.assertTrue(self.accepts(schema, {'size': {'millivcpu': 2000, 'ram_mib': 512}}))
                self.assertFalse(self.accepts(schema, {'size': {'millivcpu': 1250, 'ram_mib': 512}}))
                self.assertFalse(self.accepts(schema, {'size': {'vcpu': 2, 'ram_mib': 512}}))

    def test_catalog_choice(self):
        catalog = {'size_id': '00000000-0000-7000-8000-000000000002'}
        self.assertTrue(self.accepts('OrbSizeChoice', catalog))
        self.assertFalse(self.accepts('SizeChoice', {**catalog, 'millivcpu': 500}))
        self.assertFalse(self.accepts('SizeChoice', {'ram_mib': 512}))

    def test_cpu_caps(self):
        for name in ['QuotaCaps', 'QuotaDefaults']:
            with self.subTest(name=name):
                for cap in [None, 0, 125, 2000]:
                    self.assertTrue(self.accepts(name, {'millivcpu': cap}))
                for invalid in [{'vcpu': 2}, {'millivcpu': -1}, {'millivcpu': 0.5}]:
                    self.assertFalse(self.accepts(name, invalid))

    def test_host_cpu_policy(self):
        placement = self.components['schemas']['Settings']['properties']['placement']['properties']
        for field, default in [('control_plane_cpu_weight', 300), ('system_cpu_weight', 200),
                               ('workload_cpu_weight', 100)]:
            self.assertEqual(placement[field]['default'], default)
            for value in [1, 10000, 0, 10001, 2.5, True]:
                self.assertEqual(self.accepts('Settings', {'placement': {field: value}}),
                                 type(value) is int and 1 <= value <= 10000)
        self.assertEqual(placement['host_reserve_millivcpu']['default'], 500)
        self.assertEqual(placement['cpu_overcommit']['default'], 1.5)
        for value in [-1, 0, 500, 0.5]:
            self.assertEqual(self.accepts('Settings', {'placement': {'host_reserve_millivcpu': value}}),
                             type(value) is int and value >= 0)


class ResourceNames(unittest.TestCase):
    def test_optional_create_and_editable_name(self):
        import yaml
        from contract import API
        from jsonschema import Draft202012Validator
        doc = yaml.safe_load((API / 'nephos-api.yaml').read_text())
        schemas = doc['components']['schemas']
        patches = {path['patch']['operationId'] for path in doc['paths'].values() if 'patch' in path}
        for kind in ('Orb', 'Spark', 'Cube', 'Vpc', 'Subnet', 'SecurityGroup'):
            with self.subTest(kind=kind):
                create = schemas[kind + 'Create']
                self.assertNotIn('name', create['required'])
                self.assertIn('update' + kind, patches)
                update = Draft202012Validator({'components': doc['components'],
                                               '$ref': '#/components/schemas/' + kind + 'Update'})
                self.assertTrue(update.is_valid({'name': 'prod'}))
                self.assertFalse(update.is_valid({'name': ''}))
                self.assertFalse(update.is_valid({'name': None}))
