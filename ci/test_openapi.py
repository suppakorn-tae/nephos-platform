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


class ComponentSchemas(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import yaml
        from contract import API
        cls.components = yaml.safe_load((API / 'nephos-api.yaml').read_text())['components']

    def accepts(self, name, value):
        from jsonschema import Draft202012Validator
        schema = {'components': self.components, '$ref': f'#/components/schemas/{name}'}
        return Draft202012Validator(schema).is_valid(value)

    def test_nephos_endpoint(self):
        endpoint = {'address': '192.168.20.100', 'prefix_len': 24, 'vlan_id': 20}
        for config in [{}, {'nephos_vip': None}, {'nephos_vip': endpoint}]:
            self.assertTrue(self.accepts('ClusterConfig', config))
        for invalid in [{}, {'address': endpoint['address']}, dict(endpoint, vlan_id=0),
                        dict(endpoint, vlan_id=4095), dict(endpoint, prefix_len=33)]:
            self.assertFalse(self.accepts('ClusterConfig', {'nephos_vip': invalid}))
        field = self.components['schemas']['ClusterConfig']['properties']['nephos_vip']
        self.assertTrue(field['readOnly'])

    def test_join_storage(self):
        for payload in [{}, {'node_name': 'boreas'}, {'disk_device': '/dev/sdb'},
                        {'disk_device': '/dev/sdb', 'additional_disk_devices': ['/dev/sdc']}]:
            self.assertTrue(self.accepts('JoinTokenCreate', payload), payload)
        for payload in [{'disk_device': ''}, {'additional_disk_devices': ['/dev/sdc']},
                        {'disk_device': '/dev/sdb', 'additional_disk_devices': ['/dev/sdc', '/dev/sdc']}]:
            self.assertFalse(self.accepts('JoinTokenCreate', payload), payload)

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


class ReviewedOperations(unittest.TestCase):
    uuid = '00000000-0000-7000-8000-000000000002'
    etag = '"revision-0"'

    @classmethod
    def setUpClass(cls):
        import yaml
        from contract import API
        cls.doc = yaml.safe_load((API / 'nephos-api.yaml').read_text())
        cls.components = cls.doc['components']

    def accepts(self, name, value):
        from jsonschema import Draft202012Validator
        schema = {'components': self.components, '$ref': f'#/components/schemas/{name}'}
        return Draft202012Validator(schema).is_valid(value)

    def assert_conditional_write(self, op):
        from jsonschema import Draft202012Validator
        params = self.components['parameters']
        headers = [params[p['$ref'].split('/')[-1]] for p in op['parameters'] if '$ref' in p]
        match = next(p for p in headers if p['name'] == 'If-Match')
        self.assertTrue(match['required'])
        self.assertIn('412', op['responses'])
        self.assertIn('428', op['responses'])
        validator = Draft202012Validator(match['schema'])
        self.assertTrue(validator.is_valid(self.etag))
        for invalid in ('*', 'W/"revision-0"', '"revision-0", "revision-1"'):
            self.assertFalse(validator.is_valid(invalid))

    def test_orb_deletion_requires_reviewed_version_and_retention(self):
        op = self.doc['paths']['/projects/{project}/orbs/{orb}']['delete']
        self.assert_conditional_write(op)
        self.assertTrue(op['requestBody']['required'])
        self.assertTrue(self.accepts('DeleteOrbRequest', {'keep_volume_ids': []}))
        self.assertTrue(self.accepts('DeleteOrbRequest', {'keep_volume_ids': [self.uuid]}))
        for invalid in (None, {}, {'keep_volume_ids': None}, {'keep_volume_ids': [self.uuid] * 2}):
            self.assertFalse(self.accepts('DeleteOrbRequest', invalid))

    def test_disabled_backup_policy_has_a_first_write_version(self):
        path = self.doc['paths']['/projects/{project}/orbs/{orb}/backup-policy']
        self.assertEqual(path['get']['responses']['200']['content']['application/json']['schema'],
                         {'$ref': '#/components/schemas/BackupPolicyState'})
        for method in ('put', 'delete'):
            self.assert_conditional_write(path[method])
            self.assertIn('backup_policy_version', path[method]['x-db'])
        off = {'workload': {'id': self.uuid, 'name': 'orb'}, 'enabled': False, 'etag': self.etag}
        self.assertTrue(self.accepts('BackupPolicyState', off))
        self.assertFalse(self.accepts('BackupPolicyState', {k: v for k, v in off.items() if k != 'etag'}))
        self.assertFalse(self.accepts('BackupPolicyState', dict(off, mode='interval')))
        on = dict(off, enabled=True, mode='interval', every_n=2, unit='day', keep_last=7,
                  enabled_at='2026-12-25T06:00:00Z', next_run_at='2026-12-27T06:00:00Z')
        self.assertTrue(self.accepts('BackupPolicyState', on))
        self.assertFalse(self.accepts('BackupPolicyState', dict(on, next_run_at=None)))

    def test_backup_policy_has_exclusive_schedule_modes_and_fixed_disk_coverage(self):
        interval = {'destination_id': self.uuid, 'mode': 'interval', 'every_n': 1, 'unit': 'day'}
        cron = {'destination_id': self.uuid, 'mode': 'cron', 'cron_expr': '0 3 * * 1'}
        for start_now in (False, True):
            self.assertTrue(self.accepts('BackupPolicySet', dict(interval, start_now=start_now)))
            self.assertTrue(self.accepts('BackupPolicySet', dict(cron, start_now=start_now)))
        for invalid in (dict(interval, unit=None), dict(interval, cron_expr=cron['cron_expr']),
                        dict(cron, every_n=1), dict(cron, cron_expr=''), dict(cron, volume_ids=[])):
            self.assertFalse(self.accepts('BackupPolicySet', invalid))

    def test_replace_restore_requires_reviewed_orb_and_disk_mapping(self):
        fresh = {'mode': 'new_orb'}
        target = {'mode': 'replace', 'target_orb_id': self.uuid, 'target_orb_etag': self.etag,
                  'disk_mappings': [{'source_volume_id': self.uuid, 'target_volume_id': self.uuid}]}
        self.assertTrue(self.accepts('RestoreRequest', fresh))
        self.assertTrue(self.accepts('RestoreRequest', target))
        for invalid in (dict(target, disk_mappings=[]), dict(target, target_orb_etag='*'),
                        dict(target, mode='new_orb'), dict(fresh, mode='replace')):
            self.assertFalse(self.accepts('RestoreRequest', invalid))
        backup = {'id': self.uuid, 'project_id': self.uuid, 'state': 'succeeded',
                  'files': [{'size_bytes': 10}], 'size_bytes': 10, 'manifest_verified': False}
        self.assertTrue(self.accepts('Backup', backup))
        self.assertFalse(self.accepts('Backup', dict(backup, manifest_verified=True)))
        verified = dict(backup, manifest_verified=True, files=[{'size_bytes': 10, 'source_volume_id': self.uuid,
                                                               'kind': 'root', 'source_size_bytes': 20}])
        self.assertTrue(self.accepts('Backup', verified))
        self.assertFalse(self.accepts('Backup', dict(verified, state='running')))

    def test_optional_iam_first_token_requires_explicit_name_and_lifetime(self):
        account = {'name': 'deploy', 'role': 'member'}
        self.assertTrue(self.accepts('IamAccountCreate', account))
        for lifetime in (None, 1, 3650):
            self.assertTrue(self.accepts('IamAccountCreate', dict(account, first_token={'name': 'deploy-first',
                                                                                       'expires_in_days': lifetime})))
        for token in (None, {'name': 'deploy-first'}, {'expires_in_days': 10},
                      {'name': '', 'expires_in_days': 10}, {'name': 'deploy-first', 'expires_in_days': 0},
                      {'name': 'deploy-first', 'expires_in_days': 30, 'project_id': self.uuid}):
            self.assertFalse(self.accepts('IamAccountCreate', dict(account, first_token=token)))
