#!/usr/bin/env python3
"""Generates nephos-api.yaml, the OpenAPI 3.1 contract of the Nephos API.

Written as code so every operation gets the same parameters, errors and
extensions. Run: python3 -I src/gen_openapi.py  (from nephos-design/api/).

Extensions on every operation:
  x-mvp        1, 2 or 3 (D-53, D-62, D-106, D-112)
  x-min-role   viewer | member | owner (project roles, D-77), admin, self, public
  x-db         tables in database/schema.sql the operation reads or writes
  x-ui         hi-fi screen codes the operation serves (ui/nephos-ui-hifi-mvp*.drawio)
  x-lro        true when the call returns 202 and an Operation
  x-strata     the Strata RPC(s) Nephos calls (strata/v1/*.proto)
"""
import copy, os, sys
import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'nephos-api.yaml')

def ref(name): return {'$ref': f'#/components/schemas/{name}'}
def pref(name): return {'$ref': f'#/components/parameters/{name}'}
def rref(name): return {'$ref': f'#/components/responses/{name}'}

def obj(props, required=None, desc=None, extra=None):
    o = {'type': 'object', 'properties': props}
    if required: o['required'] = required
    if desc: o['description'] = desc
    if extra: o.update(extra)
    return o

def arr(items, desc=None):
    a = {'type': 'array', 'items': items}
    if desc: a['description'] = desc
    return a

def s(desc=None, **kw):
    o = {'type': 'string'}
    if desc: o['description'] = desc
    o.update(kw); return o

def i(desc=None, **kw):
    o = {'type': 'integer'}
    if desc: o['description'] = desc
    o.update(kw); return o

def b(desc=None, **kw):
    o = {'type': 'boolean'}
    if desc: o['description'] = desc
    o.update(kw); return o

def n(desc=None, **kw):
    o = {'type': 'number'}
    if desc: o['description'] = desc
    o.update(kw); return o

def nullable(schema):
    sc = copy.deepcopy(schema)
    if '$ref' in sc:
        return {'oneOf': [sc, {'type': 'null'}]}
    t = sc.get('type')
    sc['type'] = [t, 'null'] if isinstance(t, str) else t + ['null']
    return sc

def enum(values, desc=None):
    o = {'type': 'string', 'enum': values}
    if desc: o['description'] = desc
    return o

UUID = s(format='uuid', examples=['0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07'])
TS = s('RFC 3339 time in UTC, e.g. 2026-12-19T08:22:00Z. Stored as Unix ms (D-111).', format='date-time')
NAME = s('Lowercase letters, digits and dashes; starts with a letter.', pattern='^[a-z][a-z0-9-]{0,62}$')
CIDR = s('IPv4 range in CIDR form.', examples=['10.20.0.0/16'])
IPV4 = s(format='ipv4')
ETAG = s('Strong entity tag of this representation; send it back in If-Match.', readOnly=True)
STRONG_ETAG = s(pattern=r'^"[\x21\x23-\x7e]+"$')

C = {'schemas': {}, 'parameters': {}, 'responses': {}, 'headers': {}, 'securitySchemes': {}}
SC = C['schemas']

# ---------------------------------------------------------------- errors
SC['Problem'] = obj({
    'type': s('URI that names the problem type.', format='uri-reference', examples=['https://nephos.dev/problems/quota-exceeded']),
    'title': s('Short, stable summary of the problem type.'),
    'status': i('HTTP status code.'),
    'detail': s('What happened and what to do next, for people.'),
    'instance': s('The request path.', format='uri-reference'),
    'code': ref('ErrorCode'),
    'request_id': s('Echo of the X-Request-Id header; also in the server log.'),
    'violations': arr(ref('Violation'), 'One entry per problem, so a form can show all of them at once (C9).'),
    'retry_after_s': i('Seconds to wait before trying again, for 429 and 503.'),
    'operation_id': s('Set when the problem comes from a failed Operation.', format='uuid'),
}, ['type', 'title', 'status', 'code'],
    'The one error shape (RFC 9457 problem details, application/problem+json), with Nephos extensions.')
SC['Violation'] = obj({
    'field': s('JSON Pointer into the request body, e.g. /millivcpu. Absent for problems with no single field.'),
    'code': ref('ErrorCode'),
    'message': s(),
    'limit': n('The limit that was hit, when there is one.'),
    'requested': n('What the request asked for.'),
    'used': n('What is already used.'),
}, ['code', 'message'])
SC['ErrorCode'] = enum([
    'INVALID_ARGUMENT', 'UNAUTHENTICATED', 'SESSION_EXPIRED', 'CSRF_MISMATCH', 'PERMISSION_DENIED',
    'NOT_FOUND', 'ALREADY_EXISTS', 'CONFLICT', 'PRECONDITION_FAILED', 'PRECONDITION_REQUIRED', 'IDEMPOTENCY_KEY_REUSED',
    'FAILED_PRECONDITION', 'QUOTA_EXCEEDED', 'PROJECT_LIMIT_REACHED', 'PROJECT_CREATION_DISABLED',
    'NO_CAPACITY', 'NODE_UNAVAILABLE', 'POOL_FULL', 'RANGE_RESERVED', 'RANGE_OVERLAP',
    'RESOURCE_IN_USE', 'PROJECT_NOT_EMPTY', 'DEVICE_PINNED', 'RESIZE_NEEDS_STOP', 'RESIZE_NEEDS_RESTART',
    'UNSUPPORTED_RECORD_TYPE', 'UNSAFE_LEASE_TIMING', 'CLUSTER_READ_ONLY', 'NOT_LEADER',
    'RATE_LIMITED', 'UNAVAILABLE', 'DEADLINE_EXCEEDED', 'INTERNAL'],
    'Stable machine code. The HTTP status says the class; the code says exactly what. Strata gRPC status codes map onto these (see the PDF).')

# ---------------------------------------------------------------- common
SC['Page'] = obj({'next_page_token': nullable(s('Opaque. Absent or null on the last page.')),
                  'total_size': i('Matching items across all pages.')}, ['total_size'])
SC['Ref'] = obj({'id': UUID, 'name': s()}, ['id', 'name'], 'A reference to another resource, with its name for display.')
SC['Labels'] = obj({}, desc='Key/value labels (C1 filter, C12 Edit labels). Keys and values: lowercase, up to 63 chars.',
                   extra={'propertyNames': s(pattern='^[a-z][a-z0-9_-]{0,62}$'),
                          'additionalProperties': s(pattern='^[a-z0-9_-]{0,63}$'), 'maxProperties': 64})
SC['Actor'] = obj({'id': nullable(s(format='uuid')), 'name': s('Display name, or "Nephos" / "Strata" for the system.'),
                   'kind': enum(['account', 'iam', 'nephos', 'strata', 'stratactl'])}, ['name', 'kind'])
SC['WorkloadState'] = enum(['pending', 'creating', 'running', 'stopped', 'unknown', 'failed', 'deleting'],
                           'Observed state (workload_status.state). unknown = the home node is unreachable; never shown as stopped (H-6).')
SC['Power'] = enum(['running', 'stopped'], 'Desired power state (workload.desired_power).')
SC['Role'] = enum(['owner', 'member', 'viewer'], 'Project role (D-77).')
SC['MVP'] = i('MVP the item belongs to.', enum=[1, 2, 3])

# ---------------------------------------------------------------- operations
SC['OperationStep'] = obj({
    'seq': i(minimum=1), 'name': s(examples=['Linked clone of Ubuntu 24.04']),
    'state': enum(['pending', 'running', 'done', 'failed', 'skipped']),
    'started_at': nullable(TS), 'finished_at': nullable(TS), 'error': nullable(s())}, ['seq', 'name', 'state'])
SC['Operation'] = obj({
    'id': UUID,
    'kind': s('What runs, as <resource>.<verb>.', examples=['orb.create', 'orb.resize', 'volume.grow', 'backup.restore', 'node.remove']),
    'state': enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
    'project_id': nullable(s(format='uuid')),
    'target': obj({'type': s(examples=['orb']), 'id': UUID, 'name': s()}, ['type', 'id']),
    'progress_pct': nullable(n(minimum=0, maximum=100)),
    'steps': arr(ref('OperationStep')),
    'error': nullable(ref('Problem')),
    'result': nullable(obj({}, desc='Kind-specific result, e.g. {"resize_mode": "live"}.', extra={'additionalProperties': True})),
    'created_by': ref('Actor'),
    'created_at': TS, 'started_at': nullable(TS), 'finished_at': nullable(TS),
}, ['id', 'kind', 'state', 'target', 'steps', 'created_by', 'created_at'],
    'A long-running operation (job + job_step). Every 202 response returns one; poll GET /operations/{id} or watch operation.updated on the event stream.')

# ---------------------------------------------------------------- identity
SC['SignInMethods'] = obj({
    'has_password': b('A local password exists.'),
    'has_sso': b('An OIDC identity is linked.'),
    'sso_only': b('Administrator requires SSO. Blocks password sign-in, setup, reset and unlinking.')},
    ['has_password', 'has_sso', 'sso_only'])
SC['Account'] = obj({
    'sign_in': ref('SignInMethods'),
    'id': UUID, 'kind': enum(['local', 'sso', 'iam'], 'Account origin. A person can use both sign-in methods.'), 'username': s(), 'display_name': s(),
    'email': nullable(s(format='email')), 'is_admin': b(), 'time_zone': nullable(s('IANA zone for display only; null = the browser\'s zone (D-111, A-2).', examples=['Asia/Bangkok'])),
    'disabled': b('Disabled accounts can\'t sign in (A11, A12).'),
    'created_at': TS, 'last_sign_in_at': nullable(TS)}, ['id', 'kind', 'username', 'display_name', 'is_admin', 'created_at', 'sign_in'])
SC['AccountSummary'] = obj({'id': UUID, 'kind': enum(['local', 'sso', 'iam'], 'Account origin. A person can use both sign-in methods.'), 'username': s(), 'display_name': s()},
                           ['id', 'kind', 'username', 'display_name'], 'The fields any signed-in user may see about another account (member picker O11).')
SC['Me'] = obj({'account': ref('Account'),
                'project_limit': obj({'max_projects': nullable(i()), 'created_projects': i(), 'over_limit': b()}, ['created_projects', 'over_limit'],
                                     'From v_account_project_limit (D-66).'),
                'can_create_projects': b('H-37 and D-66 together.')}, ['account', 'project_limit', 'can_create_projects'])
SC['MeUpdate'] = obj({'email': nullable(s(format='email')), 'time_zone': nullable(s())},
                     desc='JSON Merge Patch. Display name is set by an admin (G14).')
SC['PasswordProof'] = obj({'current_password': s(format='password', writeOnly=True)},
                          ['current_password'], extra={'additionalProperties': False})
SC['SsoRedirect'] = obj({'authorization_url': s(format='uri')}, ['authorization_url'])
SC['PasswordChange'] = obj({'current_password': s(format='password', writeOnly=True),
                            'first_password': {'const': True, 'description': 'Requires a valid password setup cookie.'},
                            'new_password': s(format='password', minLength=12, writeOnly=True)}, ['new_password'],
                           extra={'additionalProperties': False, 'oneOf': [
                               {'required': ['current_password']}, {'required': ['first_password']}]})
SC['Session'] = obj({'account': ref('AccountSummary'), 'is_admin': b(), 'expires_at': TS,
                     'csrf_token': s('Send back in X-CSRF-Token on unsafe requests that use the cookie.'),
                     'auth': enum(['session', 'token'])}, ['account', 'is_admin', 'expires_at', 'auth'])
SC['LoginRequest'] = obj({'username': s(), 'password': s(format='password', writeOnly=True)}, ['username', 'password'])
SC['AuthConfig'] = obj({'cluster_name': s(examples=['homelab']),
                        'sso': obj({'enabled': b(), 'button_label': nullable(s())}, ['enabled']),
                        'nephos_version': s(examples=['1.0.0'])}, ['cluster_name', 'sso', 'nephos_version'],
                       'Public: what the sign-in page needs (G1).')
SC['SshKey'] = obj({'id': UUID, 'name': s(), 'public_key': s(), 'fingerprint': s(examples=['SHA256:q3Vt...8fPz']),
                    'type': s(examples=['ed25519', 'rsa 4096']), 'created_at': TS,
                    'last_used_at': nullable(TS), 'etag': ETAG}, ['id', 'name', 'public_key', 'fingerprint', 'created_at'])
SC['SshKeyCreate'] = obj({'name': s(maxLength=64), 'public_key': s('Starts with ssh-ed25519, ssh-rsa, ecdsa-sha2 or sk-.')}, ['name', 'public_key'])

# ---------------------------------------------------------------- projects
PROJECT_NAME = {**NAME, 'description': NAME['description'] + ' Unique per creator. Sharing does not reserve the name for members.'}
SC['Project'] = obj({'id': UUID, 'name': PROJECT_NAME, 'description': nullable(s()), 'created_by': nullable(ref('Ref')),
                     'created_at': TS, 'my_role': nullable(ref('Role')), 'etag': ETAG}, ['id', 'name', 'created_at'])
SC['ProjectCreate'] = obj({'name': PROJECT_NAME, 'description': s()}, ['name'])
SC['ProjectUpdate'] = obj({'name': PROJECT_NAME, 'description': nullable(s())}, desc='JSON Merge Patch. Renaming doesn\'t rename Orbs (O15).')
SC['Member'] = obj({'account': ref('AccountSummary'), 'role': ref('Role'), 'added_by': nullable(ref('Ref')), 'added_at': TS,
                    'last_active_at': nullable(TS), 'etag': ETAG}, ['account', 'role', 'added_at'])
SC['MemberCreate'] = obj({'account_id': UUID, 'role': ref('Role')}, ['account_id', 'role'])
SC['MemberUpdate'] = obj({'role': ref('Role')}, ['role'])
# All CPU amounts use integer millicores. Thread counts and ratios retain their units.
CPU = i('Integer millicores (1000 = 1 vCPU).', minimum=1, maximum=4294967295)
ORB_CPU = {**CPU, 'multipleOf': 1000}
QRES = ['millivcpu', 'ram_mib', 'disk_gib', 'public_ip']
SC['QuotaResource'] = enum(QRES + ['orbs', 'sparks', 'cubes'],
                           'CPU caps and usage are in millicores (1000 = 1 vCPU). orbs, sparks and cubes are counts the dashboard shows (O13, M2.14) and have no cap in schema.sql.')
SC['QuotaLine'] = obj({'resource': ref('QuotaResource'), 'used': i(),
                       'cap': nullable(i('null = unlimited; 0 = none allowed (D-90).')),
                       'source': enum(['project', 'cluster_default', 'none'], 'Where the cap comes from (D-34).')}, ['resource', 'used', 'cap', 'source'])
SC['Quotas'] = obj({'project_id': UUID, 'lines': arr(ref('QuotaLine')), 'etag': ETAG}, ['project_id', 'lines'],
                   'v_project_usage joined with v_effective_quota.')
SC['QuotaCaps'] = obj({r: nullable(i(minimum=0)) for r in QRES}, extra={'additionalProperties': False},
                      desc='JSON Merge Patch on project_quota. null removes the project\'s own cap (falls back to the cluster default); 0 = none allowed.')

# ---------------------------------------------------------------- catalog
SC['Size'] = obj({'id': UUID, 'series': s(examples=['n1']), 'name': s(examples=['medium']),
                  'full_name': s(examples=['n1.medium']), 'millivcpu': CPU, 'ram_mib': i(minimum=1),
                  'workload_count': i('Orbs using it (A15).'), 'etag': ETAG},
                 ['id', 'series', 'name', 'full_name', 'millivcpu', 'ram_mib'])
SC['SizeCreate'] = obj({'series': s(pattern='^[a-z][a-z0-9]*$'), 'name': s(pattern='^[a-z][a-z0-9]*$'),
                        'millivcpu': CPU, 'ram_mib': i(minimum=1)}, ['series', 'name', 'millivcpu', 'ram_mib'])
SC['CatalogRelease'] = obj({
    'id': UUID, 'family': enum(['ubuntu','debian','rocky','almalinux','fedora','alpine']),
    'version': s(), 'architecture': s(), 'size_bytes': i(minimum=1), 'cloud_init': b(),
    'default_user': nullable(s('Default guest login for this release, when known.')),
    'source_url': s(format='uri'), 'sha256': s(pattern='^[0-9a-f]{64}$'),
    'eol_at': nullable(TS), 'retired': b(), 'refreshed_at': TS,
    'image_id': nullable(UUID), 'enabled': b(), 'state': nullable(ref('ImageState'))},
    ['id','family','version','architecture','size_bytes','cloud_init','source_url','sha256',
     'retired','refreshed_at','enabled','image_id','state'],
    'One version per entry. No image is downloaded by refresh. State and image_id are null before first enable.')
SC['ImageState'] = enum(['uploading', 'copying', 'ready', 'failed'], 'Shown as "Copying 62%" in A16.')
SC['Image'] = obj({'id': UUID, 'release_id': nullable(UUID), 'enabled': b(), 'sha256': nullable(s(pattern='^[0-9a-f]{64}$')), 'name': s(examples=['ubuntu-24.04']), 'family': s('Groups versions in the picker (C5, A16).', examples=['Ubuntu']),
                   'version': s(examples=['24.04 LTS']), 'description': nullable(s()), 'default_user': nullable(s(examples=['ubuntu'])),
                   'location': enum(['nas', 'node']), 'node': nullable(ref('Ref')), 'size_bytes': i(),
                   'state': ref('ImageState'), 'progress_pct': nullable(n()),
                   'spark_ready': b('MVP 2: an admin marked the image bootable as a Spark (M2.17).'),
                   'cached_on': arr(ref('Ref'), 'Nodes that hold a cached copy (Strata image_cache, D-70).'),
                   'uploaded_by': nullable(ref('Ref')), 'uploaded_at': TS, 'etag': ETAG},
                  ['id', 'name', 'location', 'size_bytes', 'state', 'enabled', 'uploaded_at'])
SC['ImageCreate'] = obj({'name': s(), 'family': s(), 'version': s(), 'description': s(), 'default_user': s(),
                         'source_url': s('Optional: Strata downloads the file instead of an upload.', format='uri'),
                         'location': enum(['nas', 'node']), 'node_id': UUID}, ['name', 'location'],
                        'Custom image. If location is node, omit node_id for automatic placement. Without source_url, upload the file with PUT /admin/images/{image}/file.')
SC['ImageDestination'] = obj({'location': enum(['nas', 'node']), 'node': nullable(ref('Ref')),
    'free_bytes': i(minimum=0), 'available': b(), 'recommended': b(), 'reason': nullable(s())},
    ['location','node','available','recommended'], 'Free space is for the image library after reservations. Recheck at import time.')
SC['AdminImage'] = {'allOf': [ref('Image'), obj({
    'linked_orbs': i(minimum=0), 'usage_by_node': arr(obj({'node': ref('Ref'), 'orbs': i(minimum=0)}, ['node','orbs'])),
    'operation_id': nullable(UUID), 'original_available': b()},
    ['linked_orbs','usage_by_node','original_available'])]}
SC['ImageUpdate'] = obj({'enabled': b('Only ready images may be enabled. Disabling hides the version from new creates and preserves files and existing workloads.'), 'family': s(), 'version': s(), 'description': nullable(s()), 'default_user': nullable(s()),
                         'spark_ready': b('MVP 2. Turning it on checks the image first (M2.17).')}, desc='JSON Merge Patch.')
SC['Recipe'] = obj({'id': UUID, 'name': s(examples=['docker']), 'title': s(examples=['Docker']),
                    'versions': arr(s(), 'Every version in the recipe file, newest stable first (D-91).'),
                    'offered_versions': arr(s(), 'The newest N that Create Orb offers (cluster_settings.recipe_versions_offered, default 3); the first is the default pick.'),
                    'works_on': arr(s(), 'Image families (A17).'),
                    'suggest_pci_vendor': nullable(s('Ticked for the user when they pick a device from this PCI vendor, e.g. 10de for CUDA (D-110).')),
                    'updated_at': TS, 'etag': ETAG}, ['id', 'name', 'title', 'versions'])
SC['RecipeFile'] = obj({'file': s('The whole recipe file (A17), YAML.')}, ['file'])
SC['RecipeCreate'] = obj({'name': s(pattern='^[a-z][a-z0-9-]*$'), 'title': s(), 'file': s(),
                          'suggest_pci_vendor': nullable(s(pattern='^[0-9a-f]{4}$'))}, ['name', 'title', 'file'])
SC['DeviceState'] = enum(['found', 'assignable', 'assigned', 'attached'], 'v_device_state (H-47).')
SC['Device'] = obj({'id': UUID, 'node': ref('Ref'), 'pci_address': s(examples=['0000:41:00.0']), 'vendor_id': s(examples=['10de']),
                    'description': s(examples=['NVIDIA A100 80GB']), 'class': nullable(s(examples=['GPU'])),
                    'state': ref('DeviceState'), 'project': nullable(ref('Ref')), 'attached_to': nullable(ref('Ref')),
                    'node_up': b('False when the device\'s node is down (C33 "Node down").'), 'etag': ETAG},
                   ['id', 'node', 'pci_address', 'vendor_id', 'description', 'state'])
SC['DeviceUpdate'] = obj({'assignable': b(), 'project_id': nullable(s(format='uuid'))},
                         desc='JSON Merge Patch. Only an admin assigns a device to a project (H-47).')

# ---------------------------------------------------------------- compute
SC['SizeChoice'] = obj({'size_id': UUID, 'millivcpu': {**CPU, 'maximum': 256000}, 'ram_mib': i(minimum=128)},
                       desc='Choose a catalog size or supply both custom amounts (H-45).',
                       extra={'additionalProperties': False, 'oneOf': [
                           {'required': ['size_id'], 'maxProperties': 1},
                           {'required': ['millivcpu', 'ram_mib'], 'maxProperties': 2}]})
SC['OrbSizeChoice'] = {
    'description': 'Orbs require whole vCPUs. Validate the resolved catalog size with the same rule.',
    'allOf': [ref('SizeChoice'), obj({'millivcpu': ORB_CPU})]}
SC['Interface'] = obj({'id': UUID, 'vpc': ref('Ref'), 'subnet': ref('Ref'), 'private_ip': IPV4, 'mac': s(examples=['52:54:00:3a:8f:21']),
                       'security_groups': arr(ref('Ref')), 'public_ip': nullable(obj({'id': UUID, 'address': IPV4, 'pool': ref('Ref')}, ['id', 'address'])),
                       'dns_names': arr(s(), 'Automatic names, e.g. dev-1.default (H-43).')}, ['id', 'vpc', 'subnet', 'private_ip', 'mac'],
                      'A virtual network interface (vNIC) connects a workload to a subnet. MVP 1 supports one vNIC per workload.')
SC['AttachedVolume'] = obj({'id': UUID, 'name': s(), 'kind': enum(['root', 'data']), 'size_gib': i(), 'device_name': nullable(s(examples=['vda'])),
                            'delete_with_workload': b()}, ['id', 'name', 'kind', 'size_gib', 'delete_with_workload'])
SC['RecipeChoice'] = obj({'recipe_id': UUID, 'version': s()}, ['recipe_id', 'version'])
NETWORK_NAME = s(minLength=1, maxLength=63)
DISPLAY_NAME = {**NAME, 'description': 'Editable even while running. Renaming preserves the UUIDv7, hostname, DNS and runtime.'}

def initial_name(prefix, schema=NETWORK_NAME):
    return {**schema, 'description': f'Omit to generate {prefix}-YYYYMMDD-HHmm in UTC. On collision append -1, -2 and so on. Explicit names are never suffixed.'}

SC['Workload'] = obj({
    'id': UUID, 'project_id': UUID, 'kind': enum(['orb', 'spark', 'cube']), 'name': DISPLAY_NAME,
    'hostname': {**NAME, 'readOnly': True, 'description': 'Initial workload name, stable across display name changes.'}, 'labels': ref('Labels'),
    'state': ref('WorkloadState'), 'state_message': nullable(s()), 'desired_power': ref('Power'),
    'size': nullable(ref('Ref')), 'millivcpu': CPU, 'ram_mib': i(),
    'max_millivcpu': {**CPU, 'description': 'Live growth limit in millicores (D-50).'}, 'max_ram_mib': i('r + r_hot = k·r (D-50).'),
    'home_node': ref('Ref'), 'node_picked_by_user': b(),
    'generation': i('Bumps on every spec change (H-40).'), 'observed_generation': i('Last generation Strata reported.'),
    'interface': nullable(ref('Interface')), 'created_by': nullable(ref('Ref')), 'created_at': TS, 'updated_at': TS,
    'reported_at': nullable(TS), 'etag': ETAG},
    ['id', 'project_id', 'kind', 'name', 'state', 'desired_power', 'millivcpu', 'ram_mib', 'home_node', 'generation', 'created_at'])
SC['Workload'].update({
    'if': {'properties': {'kind': {'const': 'orb'}}},
    'then': obj({'millivcpu': ORB_CPU, 'max_millivcpu': ORB_CPU})})
SC['Orb'] = {'allOf': [ref('Workload'), obj({
    'kind': {'const': 'orb'},
    'image': nullable(ref('Ref')), 'volumes': arr(ref('AttachedVolume')), 'recipes': arr(obj({'recipe': ref('Ref'), 'version': s()}, ['recipe', 'version'])),
    'ssh_keys': arr({**SC['Ref'], 'additionalProperties': False}),
    'has_ssh_password': b('Whether an SSH password was provisioned. Omitted if unknown for a legacy Orb.', readOnly=True),
    'console_autologin': b('Trusted effective image policy (D-107, D-108). True for managed serial autologin, false for a custom guest login policy. Omitted when unknown for a legacy Orb. Only true indicates autologin.', readOnly=True),
    'device': nullable(ref('Ref')), 'backup_policy': nullable(ref('BackupPolicy')),
    'connect': obj({'ssh_command': nullable(s(examples=['ssh ubuntu@10.10.40.121'])), 'inside_vpc_ip': IPV4}),
    'etag': ETAG}, ['volumes', 'etag'])],
    'unevaluatedProperties': False,
    'description': 'An Orb (VM on Cloud Hypervisor, D-08, D-24). The serial autologin policy is independent of SSH method selection. Responses omit passwords and hashes.'}
SC['OrbSshAccess'] = obj({
    'key_ids': arr(UUID, 'Saved keys accessible to the requester from their account or a project member (D-31).'),
    'generate': b('Nephos makes a key pair when true. The private key comes back once (D-76).'),
    'pasted_keys': arr(s('An OpenSSH public key. Validate the decoded key before provisioning.',
                         pattern=(r'^(?:ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com)[ \t]+'
                                  r'(?=[A-Za-z0-9+/])(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?'
                                  r'(?:[ \t]+[^\r\n]*)?(?![\s\S])')),
                       'Used for this Orb only, never saved (D-78).'),
    'password': s('Optional SSH password. Send only its hash to guest provisioning and never persist either value in Nephos (D-32).',
                  format='password', writeOnly=True, minLength=8, pattern=r'\S'),
}, desc='Supply at least one key method, a password, or both. Any key enables passwordless sudo for the account. Password-only users enter their password for sudo.',
    extra={'additionalProperties': False, 'anyOf': [
        {'required': ['key_ids'], 'properties': {'key_ids': {'minItems': 1}}},
        {'required': ['generate'], 'properties': {'generate': {'const': True}}},
        {'required': ['pasted_keys'], 'properties': {'pasted_keys': {'minItems': 1}}},
        {'required': ['password']},
    ]})
SC['OrbCreate'] = obj({
    'name': initial_name('orb', NAME), 'labels': ref('Labels'), 'image_id': UUID,
    'size': ref('OrbSizeChoice'),
    'root_disk_gib': i('Root volume size; grows later, never shrinks (H-46).', minimum=1, default=20),
    'full_clone': b('D-69. Default false: linked clone (H-31).', default=False),
    'node_id': UUID, 'device_id': UUID,
    'network': obj({
        'subnet_id': UUID,
        'security_group_ids': arr(UUID),
        'public_ip': obj({'enabled': b(default=True), 'pool_id': UUID}, desc='D-89: on by default, from the default pool (D-109).')},
        desc='Omit subnet_id to use the project\'s default VPC, created on first use (H-16).'),
    'ssh': ref('OrbSshAccess'),
    'recipes': arr(ref('RecipeChoice'), 'D-29, D-91.'),
    'data_volumes': arr(obj({'name': s(), 'size_gib': i(minimum=1), 'delete_with_workload': b(default=True)}, ['name', 'size_gib'])),
    'user_data': s('Extra cloud-init user-data (D-13, D-52).'),
}, ['image_id', 'size', 'ssh'], extra={'additionalProperties': False})
SC['CubeUpdate'] = obj({'name': DISPLAY_NAME, 'labels': ref('Labels')}, extra={'additionalProperties': False})
label_patch = {**SC['Labels'], 'additionalProperties': nullable(SC['Labels']['additionalProperties']),
               'description': 'Null removes a key. Enforce the 64-label limit on the merged result.'}
label_patch.pop('maxProperties')
SC['OrbUpdate'] = obj({'name': DISPLAY_NAME, 'labels': nullable(label_patch), 'device': {'type': 'null', 'description': 'Explicit detach. Omission preserves the reservation.'}},
                      desc='JSON Merge Patch. A stopped Orb retains its device until explicit detach or deletion (D-116).',
                      extra={'additionalProperties': False})
SC['CreateResult'] = obj({'operation': ref('Operation'), 'resource': obj({}, extra={'additionalProperties': True}),
                          'generated_private_key': nullable(s('OpenSSH private key, only when ssh.generate was true. Shown once, never stored (D-76).'))},
                         ['operation', 'resource'])
SC['PlacementCheck'] = obj({
    'fits': b(), 'violations': arr(ref('Violation'), 'Quota and placement problems together (C9 "Fix 2 problems").'),
    'quota_after': arr(ref('QuotaLine'), 'Project usage if this went ahead (C5 summary).'),
    'candidate_nodes': arr(ref('NodeFit'), 'Nodes in N\' (Section 7.2 of the design doc), best first.'),
    'chosen_node': nullable(ref('Ref'))}, ['fits', 'violations', 'candidate_nodes'])
SC['NodeFit'] = obj({'node': ref('Ref'), 'up': b(), 'free_millivcpu': i(), 'free_ram_mib': i(), 'free_disk_gib': i('Headroom in the requested pool or the largest eligible single pool. Zero when blocked.', minimum=0),
                     'pool_id': UUID,
                     'fits': b(), 'reason': nullable(s(examples=['Too little RAM']))}, ['node', 'up', 'fits'])
SC['StopRequest'] = obj({'force': b('Pull the plug now (C25 "Force off now").', default=False),
                         'timeout_s': i('Graceful shutdown wait before forcing off.', default=120, minimum=0, maximum=3600)})
SC['ResizeRequest'] = obj({'size': ref('OrbSizeChoice'),
                           'allow_restart': b('Allow a restart when the new size is past the live limit.', default=False),
                           'allow_cold_move': b('Allow a cold move to a node with free RAM (D-71).', default=False),
                           'target_node_id': UUID}, ['size'])
SC['ResizePlan'] = obj({'mode': enum(['live', 'restart', 'stop_required', 'cold_move', 'refused'],
                                     'live within c ≤ c\' ≤ c_max and r ≤ r\' ≤ r + r_hot (H-46); shrink needs a stop.'),
                        'violations': arr(ref('Violation')), 'cold_move_targets': arr(ref('NodeFit'))}, ['mode', 'violations'])
SC['MoveRequest'] = obj({'node_id': UUID}, ['node_id'])
SC['MovePlan'] = obj({'targets': arr(ref('NodeFit')), 'copy_bytes': i(), 'estimated_downtime_s': i(),
                      'public_ip_kept': b(), 'violations': arr(ref('Violation'))}, ['targets', 'violations'])
SC['RetryRequest'] = obj({'size': ref('OrbSizeChoice')}, desc='Retry a failed create, optionally with a smaller size (C31).')
SC['DeleteOrbRequest'] = obj({
    'keep_volume_ids': {**arr(UUID, 'Attached volumes to retain as detached volumes. An explicit empty list leaves every disk subject to its reviewed delete_with_workload policy. Volumes with that policy off are always retained (D-28, D-74).'),
                        'uniqueItems': True}}, ['keep_volume_ids'], extra={'additionalProperties': False})
SC['InterfaceUpdate'] = obj({'security_group_ids': arr(UUID)}, ['security_group_ids'], 'Replaces the vNIC\'s security groups (C22).')

SC['Spark'] = {'allOf': [ref('Workload'), obj({
    'kind': {'const': 'spark'},
    'image': ref('Ref'), 'command': nullable(s('Optional command run at boot (M2.9).')),
    'booted_in_ms': nullable(i('Boot time shown in the list (M2.8).')), 'started_at': nullable(TS), 'ssh_keys': arr(ref('Ref'))})],
    'description': 'MVP 2. A Spark (microVM on Cloud Hypervisor): one root disk, no snapshots, backups or pseudo public IP (M2.10).'}
SC['SparkUpdate'] = obj({'name': DISPLAY_NAME}, ['name'], extra={'additionalProperties': False})
SC['SparkCreate'] = obj({'name': initial_name('spark', NAME), 'labels': ref('Labels'), 'image_id': UUID, 'size': ref('SizeChoice'),
                         'subnet_id': UUID, 'security_group_ids': arr(UUID), 'ssh_key_ids': arr(UUID), 'node_id': UUID,
                         'command': s()}, ['image_id', 'size'])
SC['PortMapping'] = obj({'container_port': i(minimum=1, maximum=65535), 'protocol': enum(['tcp', 'udp']),
                         'publish': b('Also on the pseudo public IP.', default=False)}, ['container_port', 'protocol'])
SC['EnvVar'] = obj({'name': s(pattern='^[A-Za-z_][A-Za-z0-9_]*$'), 'value': s()}, ['name', 'value'])
SC['VolumeMount'] = obj({'volume_id': UUID, 'path': s(examples=['/var/lib/grafana']), 'read_only': b(default=False)}, ['volume_id', 'path'])
SC['Cube'] = {'allOf': [ref('Workload'), obj({
    'kind': {'const': 'cube'},
    'oci_image': s(examples=['grafana/grafana:11.3']), 'command': nullable(arr(s())), 'ports': arr(ref('PortMapping')),
    'env': arr(ref('EnvVar')), 'mounts': arr(ref('VolumeMount')),
    'restart_policy': enum(['always', 'on-failure', 'never'])})],
    'description': 'MVP 2. A Cube (container on Podman, D-09).'}
SC['CubeCreate'] = obj({'name': initial_name('cube', NAME), 'labels': ref('Labels'), 'oci_image': s(), 'command': arr(s()), 'size': ref('SizeChoice'),
                        'subnet_id': UUID, 'security_group_ids': arr(UUID), 'public_ip': obj({'enabled': b(default=False), 'pool_id': UUID}),
                        'ports': arr(ref('PortMapping')), 'env': arr(ref('EnvVar')), 'mounts': arr(ref('VolumeMount')),
                        'restart_policy': enum(['always', 'on-failure', 'never']), 'node_id': UUID}, ['oci_image', 'size'])

# ---------------------------------------------------------------- storage
SC['Volume'] = obj({'id': UUID, 'project_id': UUID, 'name': s(), 'kind': enum(['root', 'data']),
                    'state': enum(['creating', 'ready', 'lost', 'deleting', 'unknown'], 'volume_status.state; unknown while its node is down.'),
                    'attachment': enum(['in_use', 'detached'], 'v_volume_attachment.'),
                    'size_gib': i('Grows only (H-46).'), 'used_bytes': nullable(i()), 'node': ref('Ref'), 'pool': ref('Ref'),
                    'image': nullable(ref('Ref')), 'full_clone': b(), 'attached_to': nullable(ref('Ref')), 'device_name': nullable(s()),
                    'delete_with_workload': b(), 'snapshot_count': i(), 'created_by': nullable(ref('Ref')), 'created_at': TS, 'etag': ETAG},
                   ['id', 'project_id', 'name', 'kind', 'state', 'attachment', 'size_gib', 'node', 'pool', 'created_at'])
SC['VolumeCreate'] = obj({'name': s(maxLength=63), 'size_gib': i(minimum=1), 'pool_id': UUID,
                          'attach_to_workload_id': UUID, 'from_snapshot_id': UUID, 'delete_with_workload': b(default=True)},
                         ['name', 'size_gib', 'pool_id'], 'A blank data volume, or one made from a snapshot (S6 "Create volume from it").')
SC['VolumeUpdate'] = obj({'name': s(maxLength=63), 'delete_with_workload': b()}, desc='JSON Merge Patch.')
SC['AttachRequest'] = obj({'workload_id': UUID}, ['workload_id'], 'Only workloads on the volume\'s node (S4).')
SC['GrowRequest'] = obj({'size_gib': i(minimum=1)}, ['size_gib'])
SC['Snapshot'] = obj({'id': UUID, 'name': s(), 'volume': ref('Ref'), 'workload': nullable(ref('Ref')),
                      'state': enum(['creating', 'ready', 'deleting']), 'space_used_bytes': nullable(i()),
                      'created_by': nullable(ref('Ref')), 'created_at': TS, 'etag': ETAG},
                     ['id', 'name', 'volume', 'state', 'created_at'], 'Copy-on-write, on the same pool (H-22).')
SC['TakeSnapshotRequest'] = obj({'name': s(maxLength=63), 'volume_ids': arr(UUID, 'Default: every disk of the Orb (C23).')}, ['name'])
SC['RollbackRequest'] = obj({'safety_snapshot_name': nullable(s('Take a snapshot of the current state first (S7).'))})
# A21. Only a public encryption recipient may enter the system policy.
destination_fields = {
    'name': s(minLength=1), 'kind': enum(['nfs4', 'smb3', 'usb', 'path']),
    'source': s('Server and export/share, filesystem UUID or absolute existing mount.', minLength=1),
    'directory': s('Relative to the verified mount.'), 'executor_id': UUID,
    'external': b('Admin attests independent storage. Reject known cluster storage.'),
    'mount_identity': s('Observed during the probe. Recheck before every use.')}
destination_required = ['name', 'kind', 'source', 'external']
SC['DestinationInput'] = obj(destination_fields | {
    'username': s(writeOnly=True), 'password': s(format='password', writeOnly=True)},
    destination_required, 'USB requires executor_id. SMB3 requires sealed credentials. Reuse existing credentials only for unchanged SMB endpoints. Never accept inline secrets in source.',
    extra={'additionalProperties': False})
SC['BackupDestination'] = obj(destination_fields | {
    'id': UUID, 'revision': i(minimum=1), 'etag': ETAG, 'last_test_at': nullable(TS),
    'available_bytes': nullable(i()), 'status': s()}, destination_required + ['id', 'revision', 'etag', 'mount_identity'])
SC['SystemBackupPolicy'] = obj({
    'destination_id': UUID, 'revision': i(minimum=1), 'public_recipient': s(minLength=1),
    'cron_expr': nullable(s('UTC cron. Null disables scheduled runs.')),
    'keep_last': i(minimum=1, default=7)}, ['destination_id', 'revision', 'public_recipient', 'cron_expr'],
    'External verified targets only. Encrypt every run. Never supply the offline private key.',
    extra={'additionalProperties': False})
backup_schedule_fields = {
    'mode': enum(['interval', 'cron']),
    'every_n': i('Count from enabled_at (D-95).', minimum=1),
    'unit': enum(['day', 'week', 'month'], 'Days and weeks are elapsed time. Months use the UTC enablement day and time, clamped to the last day for shorter months.'),
    'cron_expr': s('Five-field cron evaluated in UTC. Validate the expression before committing.', minLength=1, examples=['0 3 * * 1']),
}
backup_schedule_variants = {'oneOf': [
    {'properties': {'mode': {'const': 'interval'}, 'cron_expr': False}, 'required': ['every_n', 'unit']},
    {'properties': {'mode': {'const': 'cron'}, 'every_n': False, 'unit': False}, 'required': ['cron_expr']},
]}
backup_coverage = 'Each run includes the Orb root disk and all data disks attached when the run starts, including disks attached after enablement.'
SC['BackupPolicy'] = obj({
    'workload': ref('Ref'), 'enabled': b(const=True), 'etag': ETAG,
    'destination_id': nullable(UUID), **backup_schedule_fields,
    'keep_last': i(minimum=1), 'enabled_by': nullable(ref('Ref')), 'enabled_at': TS,
    'last_backup': nullable(obj({'id': UUID, 'state': s(), 'finished_at': nullable(TS), 'error': nullable(s())}, ['id', 'state'])),
    'next_run_at': TS, 'size_bytes': i('Total size of kept backups.'),
}, ['workload', 'enabled', 'etag', 'mode', 'keep_last', 'enabled_at', 'next_run_at'], backup_coverage,
    extra=backup_schedule_variants)
SC['BackupPolicyDisabled'] = obj({'workload': ref('Ref'), 'enabled': b(const=False), 'etag': ETAG},
                                ['workload', 'enabled', 'etag'], 'No recurring backup schedule is active.',
                                extra={'additionalProperties': False})
SC['BackupPolicyState'] = {'oneOf': [ref('BackupPolicyDisabled'), ref('BackupPolicy')]}
SC['BackupPolicySet'] = obj({
    'destination_id': UUID, **backup_schedule_fields, 'keep_last': i(minimum=1, default=7),
    'start_now': b('Queue one immediate run in the same commit. The recurring schedule remains anchored independently.', default=False),
}, ['mode', 'destination_id'], backup_coverage, extra={**backup_schedule_variants, 'additionalProperties': False})
SC['BackupFile'] = obj({
    'volume': nullable(ref('Ref')), 'size_bytes': i('Stored file size in bytes.'),
    'source_volume_id': {**UUID, 'description': 'Immutable volume identity from the verified manifest, even if the source volume was deleted.'},
    'kind': enum(['root', 'data']), 'source_size_bytes': i('Original disk size in bytes.', minimum=1),
}, ['size_bytes'])
SC['Backup'] = obj({'destination_id': nullable(UUID), 'id': UUID, 'project_id': UUID, 'workload': nullable(ref('Ref')),
                    'state': enum(['queued', 'running', 'succeeded', 'failed']), 'started_at': nullable(TS), 'finished_at': nullable(TS),
                    'error': nullable(s()), 'files': arr(ref('BackupFile')),
                    'manifest_verified': b('The run published a verified manifest. Restore still rechecks the files.'),
                    'size_bytes': i()}, ['id', 'project_id', 'state', 'files', 'manifest_verified', 'size_bytes'], 'One backup run (D-93). A restorable point requires a verified manifest.',
                   extra={'if': {'properties': {'manifest_verified': {'const': True}}},
                          'then': {'properties': {'state': {'const': 'succeeded'},
                                                  'files': {'minItems': 1, 'items': {'required': ['source_volume_id', 'kind', 'source_size_bytes']}}}}})
SC['RestoreDiskMapping'] = obj({'source_volume_id': UUID, 'target_volume_id': UUID}, ['source_volume_id', 'target_volume_id'],
                              extra={'additionalProperties': False})
SC['RestoreRequest'] = obj({
    'mode': enum(['new_orb', 'replace']), 'new_orb_name': NAME, 'node_id': UUID,
    'target_orb_id': UUID, 'target_orb_etag': {**STRONG_ETAG, 'description': 'Current ETag from getOrb for the reviewed replacement target.'},
    'disk_mappings': {**arr(ref('RestoreDiskMapping'), 'Map each manifest source volume to a distinct attached target volume of matching kind and sufficient size.'),
                      'minItems': 1, 'uniqueItems': True},
}, ['mode'], 'S10, S21. new_orb allocates a new Orb and fresh volumes from the manifest. replace stops the named Orb and overwrites the mapped disks.',
    extra={'additionalProperties': False, 'oneOf': [
        {'properties': {'mode': {'const': 'new_orb'}, 'target_orb_id': False, 'target_orb_etag': False, 'disk_mappings': False}},
        {'properties': {'mode': {'const': 'replace'}, 'new_orb_name': False, 'node_id': False},
         'required': ['target_orb_id', 'target_orb_etag', 'disk_mappings']},
    ]})

# ---------------------------------------------------------------- network
SC['Vpc'] = obj({'id': UUID, 'project_id': UUID, 'name': s(), 'cidr': CIDR, 'vni': i(readOnly=True), 'is_default': b(),
                 'state': enum(['record_only', 'active', 'in_conflict'], 'Derived (H-13, H-24, D-116). Recheck every range after reservation changes. Any overlap keeps in_conflict, otherwise active with workloads or record_only without.'),
                 'owner_project': ref('Ref'), 'shared_with': arr(ref('Ref')), 'peered_with': arr(ref('Ref'), 'MVP 2 only.'),
                 'subnet_count': i(), 'created_by': nullable(ref('Ref')), 'created_at': TS, 'etag': ETAG},
                ['id', 'project_id', 'name', 'cidr', 'state', 'owner_project', 'created_at'])
SC['VpcCreate'] = obj({'name': initial_name('vpc'), 'cidr': CIDR, 'first_subnet': obj({'name': initial_name('subnet'), 'cidr': CIDR}, ['cidr']),
                       'nat': b('Outbound NAT to the internet.', default=True)}, ['cidr'])
SC['VpcUpdate'] = obj({'name': NETWORK_NAME}, desc='JSON Merge Patch.')
SC['RangeSuggestion'] = obj({'cidr': CIDR, 'first_subnet_cidr': CIDR,
                             'reason': s(examples=['Free: no reserved range or visible VPC uses it.'])}, ['cidr'],
                            'H-15: r with r ∩ s = ∅ for every reserved range and visible VPC s.')
SC['Subnet'] = obj({'id': UUID, 'vpc_id': UUID, 'name': s(), 'cidr': CIDR, 'gateway_ip': IPV4,
                    'free_addresses': i(), 'total_addresses': i(), 'created_at': TS, 'etag': ETAG},
                   ['id', 'vpc_id', 'name', 'cidr', 'gateway_ip', 'created_at'])
SC['SubnetUpdate'] = obj({'name': NETWORK_NAME}, ['name'], extra={'additionalProperties': False})
SC['SubnetCreate'] = obj({'name': initial_name('subnet'), 'cidr': CIDR}, ['cidr'])
SC['Peering'] = obj({'id': UUID, 'vpc': ref('Ref'), 'peer_vpc': ref('Ref'), 'peer_project': ref('Ref'),
                     'state': enum(['active']), 'created_by': nullable(ref('Ref')), 'created_at': TS},
                    ['id', 'vpc', 'peer_vpc', 'state', 'created_at'], 'H-14: only non-overlapping ranges; routes both ways.')
SC['PeeringCreate'] = obj({'peer_vpc_id': {**UUID, 'description': 'The selected candidate vpc.id.'}}, ['peer_vpc_id'])
SC['PeeringCandidate'] = obj({'vpc': ref('Ref'), 'project': ref('Ref'), 'cidr': CIDR, 'can_peer': b(), 'reason': nullable(s())},
                             ['vpc', 'project', 'cidr', 'can_peer'],
                             'Display the owner project, VPC name and CIDR together. Identify each candidate by vpc.id.')
SC['VpcShare'] = obj({'project': ref('Ref'), 'shared_by': nullable(ref('Ref')), 'shared_at': TS, 'workload_count': i()},
                     ['project', 'shared_at'], 'H-17. The owner project keeps the range, quota and delete rights.')
SC['VpcShareCreate'] = obj({'project_id': UUID}, ['project_id'])
SC['SecurityRule'] = obj({'id': UUID, 'direction': enum(['ingress', 'egress']), 'protocol': enum(['tcp', 'udp', 'icmp', 'any']),
                          'port_from': nullable(i(minimum=1, maximum=65535)), 'port_to': nullable(i(minimum=1, maximum=65535)),
                          'remote_cidr': nullable(CIDR), 'remote_group': nullable(ref('Ref')), 'description': nullable(s())},
                         ['id', 'direction', 'protocol'])
SC['SecurityRuleCreate'] = obj({'direction': enum(['ingress', 'egress']), 'protocol': enum(['tcp', 'udp', 'icmp', 'any']),
                                'port_from': i(minimum=1, maximum=65535), 'port_to': i(minimum=1, maximum=65535),
                                'remote_cidr': CIDR, 'remote_group_id': UUID, 'description': s()},
                               ['direction', 'protocol'], 'Exactly one of remote_cidr and remote_group_id.')
SC['SecurityGroup'] = obj({'id': UUID, 'vpc': ref('Ref'), 'name': s(), 'description': nullable(s()), 'is_default': b(),
                           'rules': arr(ref('SecurityRule')), 'used_by': arr(ref('Ref')), 'created_at': TS, 'etag': ETAG},
                          ['id', 'vpc', 'name', 'is_default', 'rules', 'created_at'])
SC['SecurityGroupCreate'] = obj({'vpc_id': UUID, 'name': initial_name('sg'), 'description': s(),
                                 'from_preset_ids': arr(UUID, 'Rules are copied in and stay unlinked (D-67).')}, ['vpc_id'])
SC['SecurityGroupUpdate'] = obj({'name': NETWORK_NAME, 'description': nullable(s())}, desc='JSON Merge Patch.')
SC['RulePreset'] = obj({'id': UUID, 'name': s(examples=['web']), 'description': nullable(s()),
                        'rules': arr(obj({'direction': s(), 'protocol': s(), 'port_from': nullable(i()), 'port_to': nullable(i()), 'remote_cidr': CIDR}))},
                       ['id', 'name', 'rules'])
SC['ApplyPresetRequest'] = obj({'preset_id': UUID}, ['preset_id'])
SC['IpPool'] = obj({'id': UUID, 'name': s(), 'subnet_cidr': CIDR, 'range_start': IPV4, 'range_end': IPV4, 'is_default': b(),
                    'nodes': arr(ref('Ref'), 'Nodes on the pool\'s network that can answer ARP (D-109).'),
                    'in_use': i(), 'size': i(), 'created_at': TS, 'etag': ETAG},
                   ['id', 'name', 'subnet_cidr', 'range_start', 'range_end', 'is_default', 'nodes'])
SC['HostInterface'] = obj({'name': s(), 'link_up': b(), 'vlan_id': i('Only when reported by Strata.', minimum=1, maximum=4094)}, ['name', 'link_up'], 'A host network interface reported by Strata.')
SC['PoolBinding'] = obj({'node_id': UUID, 'interface': s(pattern=r'.*\S.*')}, ['node_id', 'interface'])
bindings = arr(ref('PoolBinding'), 'One interface per serving node. Revalidate against live Strata inventory on save.')
bindings['minItems'] = 1
SC['AdminIpPool'] = dict(SC['IpPool'], properties={**SC['IpPool']['properties'], 'bindings': bindings},
                        required=[*SC['IpPool']['required'], 'bindings'])
SC['IpPoolCreate'] = obj({'name': NAME, 'subnet_cidr': CIDR, 'range_start': IPV4, 'range_end': IPV4,
                          'bindings': bindings, 'is_default': b(default=False)}, ['name', 'subnet_cidr', 'range_start', 'range_end', 'bindings'])
SC['IpPoolUpdate'] = obj({'name': NAME, 'range_start': IPV4, 'range_end': IPV4, 'bindings': bindings, 'is_default': b()},
                         desc='JSON Merge Patch. Setting is_default moves the mark from the old default (A19 "Make default").')
SC['PublicIp'] = obj({'id': UUID, 'address': IPV4, 'pool': ref('Ref'), 'project_id': UUID, 'attached_to': nullable(ref('Ref')),
                      'private_ip': nullable(IPV4), 'allocated_at': TS, 'etag': ETAG}, ['id', 'address', 'pool', 'project_id', 'allocated_at'],
                     'A pseudo public IP from a LAN pool (H-20, D-85, D-109); counts against the quota (D-88).')
SC['PublicIpCreate'] = obj({'pool_id': UUID, 'workload_id': UUID}, desc='Allocate from a pool (default pool if omitted), optionally straight onto a workload.')
SC['AssignRequest'] = obj({'workload_id': UUID}, ['workload_id'], 'Moves the address; the new holder\'s node sends a gratuitous ARP (H-20). Only to a workload on one of the pool\'s nodes.')
SC['VirtualIp'] = obj({'id': UUID, 'subnet': ref('Ref'), 'vpc': ref('Ref'), 'name': s(), 'address': IPV4,
                       'allowed': arr(ref('Ref'), 'Workloads allowed to hold it.'),
                       'holder': nullable(ref('Ref')), 'state': enum(['held', 'unheld']), 'holder_reported_at': nullable(TS),
                       'created_at': TS, 'etag': ETAG}, ['id', 'subnet', 'name', 'address', 'allowed', 'state', 'created_at'],
                      'H-50: moves between allowed workloads by gratuitous ARP, even while Nephos is down; Nephos only records the holder.')
SC['VirtualIpCreate'] = obj({'subnet_id': UUID, 'name': s(maxLength=63), 'address': IPV4,
                             'allowed_workload_ids': arr(UUID)}, ['subnet_id', 'name'], 'Omit address to take a free one in the subnet (N10).')
SC['VirtualIpUpdate'] = obj({'name': s(maxLength=63), 'allowed_workload_ids': arr(UUID)}, desc='JSON Merge Patch; allowed_workload_ids replaces the list.')
SC['DnsRecord'] = obj({'id': UUID, 'vpc_id': UUID, 'name': s(examples=['api']), 'fqdn': s(examples=['api.train-net']),
                       'type': enum(['A', 'AAAA', 'CNAME', 'TXT', 'SRV', 'PTR']), 'value': s(), 'ttl': i(),
                       'source': enum(['automatic', 'user'], 'Automatic: every workload\'s A and PTR (H-43); read-only.'),
                       'created_by': nullable(ref('Ref')), 'created_at': nullable(TS), 'etag': ETAG},
                      ['id', 'vpc_id', 'name', 'type', 'value', 'ttl', 'source'])
SC['DnsRecordCreate'] = obj({'name': s(maxLength=253), 'type': enum(['A', 'AAAA', 'CNAME', 'TXT', 'SRV'],
                                                                         'MX and NS are refused with UNSUPPORTED_RECORD_TYPE (H-43).'),
                             'value': s(), 'ttl': i(minimum=1, maximum=86400, default=300)}, ['name', 'type', 'value'])
SC['DnsRecordUpdate'] = obj({'value': s(), 'ttl': i(minimum=1, maximum=86400)}, desc='JSON Merge Patch.')
# ---------------------------------------------------------------- monitoring
SC['MetricDescriptor'] = obj({'name': s(examples=['orb.cpu.utilization']), 'resource_type': enum(['orb', 'spark', 'cube', 'volume', 'node', 'pool', 'project']),
                              'category': enum(['cpu', 'memory', 'disk', 'network', 'uptime']), 'title': s(examples=['CPU utilization']),
                              'unit': s(examples=['%', 'MiB/s', 'Mbit/s', 'tasks', 'ops/s']), 'kind': enum(['gauge', 'rate', 'counter']),
                              'labels': arr(s(), 'Labels to group by, e.g. device, interface.'),
                              'stored': b('False when no series is stored for this metric.'),
                              'mvp': ref('MVP')}, ['name', 'resource_type', 'category', 'title', 'unit', 'kind'])
SC['MetricQuery'] = obj({
    'metric': s(examples=['orb.cpu.utilization']),
    'filter': obj({'resource_ids': arr(UUID), 'node_ids': arr(UUID), 'labels': ref('Labels')}),
    'group_by': arr(enum(['resource', 'node', 'image', 'device', 'interface'])),
    'aggregation': enum(['mean', 'max', 'min', 'sum', 'count', 'p50', 'p95', 'p99'], 'Cross-series reducer after alignment.'),
    'alignment_period_s': i('Bucket width. Ranges over the full-detail window use hourly averages.', minimum=10, default=60),
    'aligner': enum(['mean', 'max', 'min', 'rate', 'delta']),
    'start': TS, 'end': TS}, ['metric', 'start', 'end'])
SC['MetricSeries'] = obj({'labels': obj({}, extra={'additionalProperties': s()}), 'resource': nullable(ref('Ref')),
                          'points': arr(arr(n(), None), '[t_ms, value] pairs, t_ms = Unix ms UTC, oldest first. Compact on purpose.'),
                          'stats': obj({'last': nullable(n()), 'mean': nullable(n()), 'max': nullable(n()), 'min': nullable(n())})},
                         ['labels', 'points'])
SC['MetricResult'] = obj({'metric': ref('MetricDescriptor'), 'tier': enum(['full', 'hourly'], 'Which store answered (H-41).'),
                          'alignment_period_s': i(), 'series': arr(ref('MetricSeries')), 'truncated': b()},
                         ['metric', 'tier', 'alignment_period_s', 'series'])
SC['DashboardChart'] = obj({'title': s(maxLength=100), 'query': ref('MetricQuery'),
                            'range': s('Optional relative window, e.g. 1h, 24h, 7d; overrides start/end when opened.', examples=['24h'])},
                           ['query'], 'One chart saved from the Metrics explorer (O1, M2.15).')
SC['Dashboard'] = obj({'id': UUID, 'project_id': UUID, 'name': s(maxLength=100), 'charts': arr(ref('DashboardChart')),
                       'created_by': nullable(ref('Ref')), 'created_at': TS, 'updated_at': TS, 'etag': ETAG},
                      ['id', 'project_id', 'name', 'charts', 'created_at', 'updated_at'],
                      'A saved monitoring dashboard (O1, M2.15 "Save to dashboard").')
SC['DashboardCreate'] = obj({'name': s(minLength=1, maxLength=100), 'charts': arr(ref('DashboardChart'))}, ['name'])
SC['DashboardUpdate'] = obj({'name': s(minLength=1, maxLength=100), 'charts': arr(ref('DashboardChart'))},
                            desc='JSON Merge Patch; charts replaces the list.')
SC['AlertPolicy'] = obj({'id': UUID, 'project_id': nullable(s(format='uuid')), 'name': s(), 'enabled': b(),
                         'built_in': nullable(enum(['node_down', 'pool_warn', 'pool_block', 'workload_crashed', 'range_reserved', 'backup_failed', 'quota_near_cap'])),
                         'condition': nullable(ref('AlertCondition')), 'applies_to': s(examples=['All Orbs in ml']),
                         'notify': arr(enum(['bell']), 'Only the bell in v1 (H-48).'), 'created_at': TS, 'etag': ETAG},
                        ['id', 'name', 'enabled', 'notify'],
                        'O6, O7. Built-in policies can only be switched on and off.')
SC['AlertCondition'] = obj({'metric': s(), 'filter': obj({'resource_ids': arr(UUID), 'labels': ref('Labels')}),
                            'aggregation': enum(['mean', 'max', 'min']), 'comparison': enum(['above', 'below']), 'threshold': n(),
                            'duration_s': i('Must hold for this long, e.g. 900 for 15 min.', minimum=60)},
                           ['metric', 'comparison', 'threshold', 'duration_s'], 'Checked every minute.')
SC['AlertPolicyCreate'] = obj({'name': s(), 'condition': ref('AlertCondition'), 'enabled': b(default=True)}, ['name', 'condition'])
SC['AlertPolicyUpdate'] = obj({'name': s(), 'condition': ref('AlertCondition'), 'enabled': b()}, desc='JSON Merge Patch; built-in policies accept only enabled.')
SC['PolicyPreview'] = obj({'would_have_tripped': i(), 'series': arr(ref('MetricSeries'))}, ['would_have_tripped'], 'O7 preview over the last day.')
SC['Incident'] = obj({'id': UUID, 'kind': s(examples=['node_down', 'workload_crashed', 'policy']), 'severity': enum(['info', 'warning', 'critical']),
                      'policy': nullable(ref('Ref')), 'project_id': nullable(s(format='uuid')), 'resource': nullable(obj({'type': s(), 'id': UUID, 'name': s()})),
                      'message': s(), 'status': enum(['open', 'acknowledged', 'resolved']), 'raised_at': TS, 'acknowledged_by': nullable(ref('Ref')),
                      'acknowledged_at': nullable(TS), 'resolved_at': nullable(TS), 'peak': nullable(n())},
                     ['id', 'kind', 'severity', 'message', 'status', 'raised_at'],
                     'An alert row (schema.sql alert).')
SC['IncidentEvent'] = obj({'at': TS, 'event': s(examples=['Opened: CPU above 80% since 11:25'])}, ['at', 'event'])
SC['Notification'] = obj({'id': i('Outbox id; also the SSE event id, so the bell catches up from the last one it saw (D-73).'),
                          'title': s(), 'body': s(), 'project_id': nullable(s(format='uuid')), 'incident_id': nullable(s(format='uuid')),
                          'link': nullable(s('Dashboard path to open, e.g. /projects/{id}/orbs/{id}.')), 'created_at': TS, 'read': b()},
                         ['id', 'title', 'body', 'created_at', 'read'])
SC['ReadMark'] = obj({'through_id': i('Everything up to and including this id is read.', minimum=0)}, ['through_id'])
SC['AuditEvent'] = obj({'id': i(), 'at': TS, 'actor': ref('Actor'), 'via_token': nullable(ref('Ref')), 'project_id': nullable(s(format='uuid')),
                        'action': enum(['create', 'update', 'delete']), 'resource_type': s(), 'resource_id': s(), 'resource_name': nullable(s()),
                        'detail': obj({}, extra={'additionalProperties': True}), 'summary': s('One line for the Activity tables (C24, O9, A23).')},
                       ['id', 'at', 'actor', 'action', 'resource_type', 'resource_id', 'summary'], 'Append-only (H-44).')
SC['SearchHit'] = obj({'type': s(examples=['orb', 'volume', 'backup', 'chart', 'service']), 'id': nullable(s()), 'name': s(),
                       'project': nullable(ref('Ref')), 'subtitle': nullable(s(examples=['Orb · n1.large · forge-2 · Unknown'])), 'link': s()},
                      ['type', 'name', 'link'])
SC['ClusterStatus'] = obj({
    'quorum': enum(['holds', 'lost'], 'D-97. lost means read-only: writes return 503 CLUSTER_READ_ONLY.'),
    'voters_up': i(), 'voters': i(), 'leader': nullable(ref('Ref')), 'stand_ins': arr(ref('Ref'), 'Compute nodes voting in place of a preferred one (D-59).'),
    'nodes_up': i(), 'nodes': i(), 'down': arr(obj({'node': ref('Ref'), 'since': TS}, ['node', 'since'])),
    'status': enum(['healthy', 'degraded', 'read_only']), 'nephos_version': s(), 'term': i('Raft term of the current leader.')},
    ['quorum', 'voters_up', 'voters', 'nodes_up', 'nodes', 'status'], 'One Strata status call (D-97), as the top-bar pill shows it (T17, G6).')
SC['ProjectSummary'] = obj({'project': ref('Project'), 'counts': obj({k: obj({'total': i(), 'by_state': obj({}, extra={'additionalProperties': i()})}, ['total'])
                                                                         for k in ['orbs', 'sparks', 'cubes', 'volumes', 'backups', 'alerts']} |
                                                                        {'vpcs': obj({'total': i()}, ['total'], 'VPCs this project owns. VPCs shared into the project are excluded.', extra={'additionalProperties': False})}),
                            'quotas': ref('Quotas'), 'recent_activity': arr(ref('AuditEvent')), 'cluster': ref('ClusterStatus')},
                           ['project', 'counts', 'quotas'], 'Everything the project dashboard needs in one read (G6, M2.7).')

# ---------------------------------------------------------------- admin
SC['NodeWorkload'] = obj({'id': UUID, 'name': s(), 'project': ref('Ref'), 'kind': enum(['orb', 'spark', 'cube']),
                          'state': ref('WorkloadState'), 'millivcpu': CPU, 'ram_mib': i(minimum=1)},
                         ['id', 'name', 'project', 'kind', 'state', 'millivcpu', 'ram_mib'])
SC['NodeVolume'] = obj({'id': UUID, 'name': s(), 'project': ref('Ref'), 'pool': ref('Ref'), 'size_gib': i(minimum=1),
                        'workload': nullable(ref('Ref')), 'attachment': enum(['in_use', 'detached'])},
                       ['id', 'name', 'project', 'pool', 'size_gib', 'workload', 'attachment'])
SC['Node'] = obj({'id': UUID, 'name': s(), 'role': enum(['voter', 'learner', 'compute'], 'Strata member.role (D-54).'),
                  'is_leader': b(), 'preferred_control': b('D-57.'), 'leader_rank': i('Lower leads first (D-58).'),
                  'health': enum(['ready', 'unreachable', 'upgrading', 'joining']), 'down_since': nullable(TS),
                  'stand_in_at': nullable(s('When Strata would promote a stand-in if the node stays down (A6, D-59).', format='date-time')),
                  'cpu_threads': i(), 'ram_mib': i(), 'disk_device': s(), 'additional_disk_devices': arr(s()),
                  'cpu_overcommit': nullable(n('Node override. Null inherits the cluster CPU ratio.', minimum=1)),
                  'effective_cpu_overcommit': n(minimum=1, readOnly=True),
                  'allocated': obj({'millivcpu': i(minimum=0), 'millivcpu_limit': i('floor(max(0, cpu_threads × 1000 − host_reserve_millivcpu) × effective_cpu_overcommit).', minimum=0), 'ram_mib': i(), 'ram_limit_mib': i('M_n − H_n.'),
                                    'disk_gib': i(), 'disk_limit_gib': i('Sum of pool limits for reporting only.'), 'running_workloads': i()}),
                  'certificate': obj({'serial': s(), 'not_after': TS, 'renews_at': TS}),
                  'strata_version': nullable(s()), 'joined_at': TS, 'etag': ETAG},
                 ['id', 'name', 'role', 'is_leader', 'health', 'cpu_threads', 'ram_mib', 'joined_at'])
SC['NodeSummary'] = obj({'id': UUID, 'name': s(), 'up': b(), 'free_millivcpu': i(), 'free_ram_mib': i()}, ['id', 'name', 'up'],
                        'What any signed-in user may see about a node, for pickers (C7, C27, S2).')
SC['NodeUpdate'] = obj({'preferred_control': b(), 'leader_rank': i(minimum=0), 'cpu_overcommit': nullable(n(minimum=1))},
                       desc='Send CPU separately from control preferences. Null restores inheritance. Omitted fields stay unchanged.',
                       extra={'additionalProperties': False, 'not': {'required': ['cpu_overcommit'],
                              'anyOf': [{'required': ['preferred_control']}, {'required': ['leader_rank']}]}})
SC['JoinTokenCreate'] = obj({'node_name': NAME, 'disk_device': s(minLength=1, examples=['/dev/nvme0n1p3']), 'additional_disk_devices': {'type': 'array', 'items': s(minLength=1), 'uniqueItems': True, 'examples': [['/dev/nvme1n1']]}, 'ttl_s': i(default=3600, minimum=60)}, desc='Omit devices for local discovery and confirmation during join.', extra={'dependentRequired': {'additional_disk_devices': ['disk_device']}})
SC['JoinToken'] = obj({'id': UUID, 'cluster_name': s(examples=['homelab']), 'vip_address': s(examples=['192.168.1.100']), 'token': s('Shown once; only its hash is kept (H-26).', examples=['njt_4fQ9...k2Lx']),
                       'command': s(examples=['sudo stratad join --token njt_...']), 'ca_sha256': s('Pins the CA during join.'),
                       'expires_at': TS}, ['id', 'token', 'command', 'expires_at', 'cluster_name', 'vip_address'])
SC['StoragePool'] = obj({'id': UUID, 'node': ref('Ref'), 'name': s(), 'size_bytes': i(), 'used_bytes': i(), 'promised_bytes': i(),
                         'usage': n('u = used / size.'), 'warn_pct': nullable(i()), 'block_pct': nullable(i()),
                         'disk_overcommit': nullable(n('Pool override. Null inherits the cluster disk ratio.', minimum=1)),
                         'effective_disk_overcommit': n(minimum=1, readOnly=True),
                         'disk_limit_gib': i('Physical GiB times effective disk ratio, rounded down.', minimum=0, readOnly=True),
                         'free_disk_gib': i('Remaining logical GiB, zero at the physical block threshold.', minimum=0, readOnly=True),
                         'effective_warn_pct': i(), 'effective_block_pct': i(), 'state': enum(['healthy', 'warning', 'blocked', 'unknown']),
                         'reported_at': TS, 'etag': ETAG}, ['id', 'node', 'name', 'size_bytes', 'used_bytes', 'state'])
SC['StoragePoolUpdate'] = obj({'disk_overcommit': nullable(n(minimum=1)),
                               'warn_pct': nullable(i(minimum=1, maximum=100)), 'block_pct': nullable(i(minimum=1, maximum=100))},
                              desc='Null restores the cluster default. Omitted fields stay unchanged (H-34, H-36).', extra={'additionalProperties': False})
SC['NephosVip'] = obj({
    'address': s(format='ipv4', examples=['192.168.20.100']),
    'prefix_len': i(minimum=1, maximum=32),
    'vlan_id': i(minimum=1, maximum=4094, examples=[20]),
}, ['address', 'prefix_len', 'vlan_id'], desc='Dedicated Nephos endpoint selected at activation.')
SC['ClusterConfig'] = obj({
    'voter_target': i(minimum=1, default=3), 'promotion_wait_s': i(minimum=1, default=300),
    'lease_ms': i(default=4000), 'election_timeout_ms': i(default=6000), 'drift_margin_ms': i(default=500),
    'underlay_mtu': i(enum=[1500, 9000], default=1500), 'vip_address': s(readOnly=True),
    'nephos_vip': {**nullable(ref('NephosVip')), 'readOnly': True,
                   'description': 'Dedicated Nephos VIP. Null means shared. An omitted value is unknown.'},
    'etag': ETAG},
    desc='Strata\'s cluster settings (strata-cluster.sql cluster). lease_ms + drift_margin_ms < election_timeout_ms, else 422 UNSAFE_LEASE_TIMING (D-104).')
SC['Settings'] = obj({
    'placement': obj({'cpu_overcommit': n('Default for nodes.', minimum=1, default=1.5),
                      'disk_overcommit': n('Default for storage pools.', minimum=1, default=2.0),
                      'host_reserve_millivcpu': i('Per node, before CPU overcommit. Zero disables the reserve.', minimum=0, default=500),
                      'control_plane_cpu_weight': i('Relative weight of control.slice.', minimum=1, maximum=10000, default=300),
                      'system_cpu_weight': i('Relative weight of system.slice.', minimum=1, maximum=10000, default=200),
                      'workload_cpu_weight': i('Relative weight of strata.slice for all workloads together.', minimum=1, maximum=10000, default=100),
                      'host_reserve_base_mib': i(default=1024), 'host_reserve_per_vm_mib': i(default=50), 'live_growth_factor': n(minimum=1, default=2.0)}),
    'pools': obj({'warn_pct': i(default=80), 'block_pct': i(default=90)}),
    'metrics': obj({'full_days': i(default=7), 'hourly_days': i(default=365)}),
    'projects': obj({'allow_project_creation': b(default=True), 'default_max_projects': nullable(i(minimum=0))}),
    'recipes': obj({'versions_offered': i('Create Orb offers the newest N versions of each recipe (Tae, 19 Dec).', minimum=1, default=3)}),
    'backups': obj({'folder': nullable(s()), 'bandwidth_bps': i(default=1000000000),
                    'db_copy': obj({'enabled': b(default=False), 'folder': nullable(s()), 'cron': nullable(s())})}),
    'etag': ETAG}, desc='Nephos\'s cluster_settings row. PATCH is JSON Merge Patch.')
SC['QuotaDefaults'] = obj({r: nullable(i(minimum=0)) for r in QRES} | {'etag': ETAG}, extra={'additionalProperties': False},
                          desc='CPU caps use integer millicores. A null value removes the default cap.')
SC['AdminUser'] = {'allOf': [ref('Account'), obj({'projects_created': i(), 'max_projects': nullable(i()), 'over_limit': b()})]}
SC['AdminUserCreate'] = obj({'username': s(maxLength=64), 'display_name': s(), 'email': s(format='email'), 'password': s(format='password', writeOnly=True, minLength=12),
                             'is_admin': b(default=False), 'max_projects': nullable(i(minimum=0))}, ['username', 'display_name', 'password'])
SC['AdminUserUpdate'] = obj({'sso_only': b('Require a linked, enabled SSO identity for this person.'), 'display_name': s(), 'email': nullable(s(format='email')), 'is_admin': b(), 'max_projects': nullable(i(minimum=0)), 'disabled': b()},
                            desc='JSON Merge Patch. max_projects null = the system default (D-66).')
SC['PasswordReset'] = obj({'new_password': s(format='password', writeOnly=True, minLength=12)}, ['new_password'])
SC['SsoConfig'] = obj({'enabled': b(), 'issuer': nullable(s(format='uri')), 'client_id': nullable(s()),
                       'client_secret': s('Write-only; sealed in the store (sealed_secret). Omit to keep the current one.', writeOnly=True),
                       'client_secret_set': b(readOnly=True), 'button_label': nullable(s()), 'etag': ETAG},
                      desc='A13. Preserve local admin access (H-30). Project roles stay in Nephos (D-75).')
SC['AdminProject'] = {'allOf': [ref('Project'), obj({'caps': obj({r: nullable(i()) for r in QRES}), 'uses_defaults': b()})]}
SC['ReservedRange'] = obj({'id': UUID, 'cidr': CIDR, 'label': s(), 'conflicting_vpcs': arr(ref('Ref')), 'created_at': TS}, ['id', 'cidr', 'label', 'created_at'])
SC['ReservedRangeCreate'] = obj({'cidr': CIDR, 'label': s()}, ['cidr', 'label'])
SC['TailscaleConfig'] = obj({
    'state': enum(['off', 'connecting', 'connected', 'error'], 'readOnly.'),
    'tailnet': nullable(s(readOnly=True, examples=['homelab'])),
    'auth_key': s('A reusable, pre-approved key; write-only, sealed in the store (M2.3).', writeOnly=True),
    'machine_name': s('Defaults to the VPC name. Replicas show up as <name>-1, <name>-2.', examples=['train-net']), 'replica_node_ids': arr(UUID, 'Optional. Omit or leave empty to let Nephos pick 2 healthy nodes automatically (preferring nodes hosting the VPC); pass node IDs to pin replicas explicitly (D-44).'),
    'replicas': arr(ref('Ref'), 'readOnly.'), 'advertise': enum(['every_subnet', 'selected'], 'every_subnet advertises each subnet as it appears.'),
    'routes_advertised': i(readOnly=True), 'routes_approved': i(readOnly=True), 'message': nullable(s(readOnly=True)), 'etag': ETAG},
    desc='MVP 2 (D-44, D-112): one Tailscale subnet router per VPC (M2.2, M2.3).')
SC['CloudflareConfig'] = obj({
    'state': enum(['off', 'connecting', 'connected', 'error'], 'readOnly.'),
    'tunnel_token': s('Write-only, sealed in the store.', writeOnly=True), 'tunnel_name': nullable(s(readOnly=True, examples=['nephos-homelab'])),
    'zone': nullable(s(examples=['example.com'])), 'replica_node_ids': arr(UUID), 'replicas': arr(ref('Ref'), 'readOnly.'),
    'message': nullable(s(readOnly=True)), 'etag': ETAG}, desc='MVP 2: one cloudflared tunnel per cluster, 2 copies (M2.4).')
SC['TunnelRoute'] = obj({'vpc': ref('Ref'), 'project': ref('Ref'), 'subnet': ref('Ref'), 'cidr': CIDR,
                         'advertised': b(), 'approved': b('Approved in the Tailscale admin console, as the router sees it.')},
                        ['vpc', 'subnet', 'cidr', 'advertised'],
                        'Each subnet advertises its real CIDR directly (no 198.18.0.0/15 mapping, D-44). Overlapping CIDRs between VPCs are separated by tailnets or ACLs.')
SC['PublishedHostname'] = obj({'id': UUID, 'hostname': s(examples=['grafana-lab.example.com']), 'workload': ref('Ref'), 'project': ref('Ref'),
                               'port': i(minimum=1, maximum=65535), 'protocol': enum(['http', 'https']), 'access': b('Visitors sign in with Cloudflare Access (M2.5).'),
                               'created_at': TS, 'etag': ETAG}, ['id', 'hostname', 'workload', 'port', 'protocol', 'access', 'created_at'],
                              'MVP 2: a workload port published through Cloudflare Tunnel (M2.4, M2.5).')
SC['PublishedHostnameCreate'] = obj({'name': s('The label in the zone, e.g. grafana-lab.', pattern='^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
                                     'workload_id': UUID, 'port': i(minimum=1, maximum=65535), 'protocol': enum(['http', 'https']),
                                     'access': b(default=False)}, ['name', 'workload_id', 'port', 'protocol'])
SC['PublishedHostnameUpdate'] = obj({'workload_id': UUID, 'port': i(minimum=1, maximum=65535), 'protocol': enum(['http', 'https']), 'access': b()},
                                    desc='JSON Merge Patch.')
SC['BackupRun'] = obj({'id': UUID, 'kind': enum(['workload', 'db_copy', 'system']), 'destination_id': nullable(UUID), 'revision': i(minimum=1), 'verified_at': nullable(TS), 'what': s(), 'project': nullable(ref('Ref')),
                       'state': s(), 'started_at': nullable(TS), 'finished_at': nullable(TS), 'size_bytes': nullable(i()), 'error': nullable(s())},
                      ['id', 'kind', 'what', 'state'], 'A21 recent runs: workload, encrypted system backups and database copies (D-92).')
SC['ClusterOverview'] = obj({'status': ref('ClusterStatus'),
                             'capacity': obj({'millivcpu_allocated': i(minimum=0), 'millivcpu_limit': i(minimum=0), 'ram_allocated_mib': i(), 'ram_limit_mib': i(),
                                              'disk_promised_gib': i(), 'disk_limit_gib': i(), 'public_ips_used': i(), 'public_ips_total': i()}),
                             'pools': arr(ref('StoragePool')), 'nodes': arr(ref('Node')), 'open_incidents': arr(ref('Incident'))},
                            ['status', 'capacity'], 'A1, M2.16.')

# ---------------------------------------------------------------- MVP 3
SC['ApiToken'] = obj({'id': UUID, 'name': s(), 'prefix': s('First characters, to recognise it (nph_7Kq2).'), 'owner': ref('AccountSummary'),
                      'project': nullable(ref('Ref')), 'created_at': TS, 'expires_at': nullable(TS), 'revoked_at': nullable(TS),
                      'last_used_at': nullable(TS), 'state': enum(['active', 'expired', 'revoked'])},
                     ['id', 'name', 'prefix', 'owner', 'created_at', 'state'], 'MVP 3 (H-42, D-106). project null = all the owner\'s projects.')
SC['ApiTokenCreate'] = obj({'name': s(maxLength=64), 'project_id': nullable(s(format='uuid')), 'expires_in_days': nullable(i(minimum=1, maximum=3650))}, ['name'])
SC['ApiTokenSecret'] = obj({'token': ref('ApiToken'), 'secret': s('Shown once; Nephos keeps only its hash.', examples=['nph_7Kq2vX9mR4tL8wB1sF6hJ3yN0cD5aE2g'])}, ['token', 'secret'])
SC['IamAccount'] = obj({'account': ref('AccountSummary'), 'description': nullable(s()), 'role': ref('Role'), 'disabled': b(),
                        'token_count': i(), 'created_by': nullable(ref('Ref')), 'created_at': TS, 'last_used_at': nullable(TS), 'etag': ETAG},
                       ['account', 'role', 'disabled', 'created_at'], 'MVP 3 (D-30, D-62). Exists only inside one project; no dashboard sign-in.')
SC['IamFirstTokenCreate'] = obj({
    'name': s(minLength=1, maxLength=64),
    'expires_in_days': nullable(i('Token lifetime in days from issuance. Send null to explicitly choose no expiry.', minimum=1, maximum=3650)),
}, ['name', 'expires_in_days'], 'Scoped to the IAM account\'s project.', extra={'additionalProperties': False})
SC['IamAccountCreate'] = obj({'name': NAME, 'description': s(), 'role': ref('Role'), 'first_token': ref('IamFirstTokenCreate')}, ['name', 'role'],
                            'Omit first_token to create the account without a token.')
SC['IamAccountCreated'] = obj({'iam_account': ref('IamAccount'), 'first_token': nullable(ref('ApiTokenSecret'))}, ['iam_account'])
SC['IamAccountUpdate'] = obj({'description': nullable(s()), 'role': ref('Role'), 'disabled': b()}, desc='JSON Merge Patch.')
SC['DeviceCodeRequest'] = obj({'client_id': s(const='nephos-cli'), 'device_name': s(examples=['tae-laptop'])}, ['client_id'])
SC['DeviceCode'] = obj({'device_code': s(), 'user_code': s(examples=['KQ7F-2M9X']), 'verification_uri': s(format='uri'),
                        'verification_uri_complete': s(format='uri'), 'expires_in': i(), 'interval': i(default=5)},
                       ['device_code', 'user_code', 'verification_uri', 'expires_in', 'interval'], 'RFC 8628 device authorization response.')
SC['DeviceTokenRequest'] = obj({'grant_type': s(const='urn:ietf:params:oauth:grant-type:device_code'), 'device_code': s(), 'client_id': s()},
                               ['grant_type', 'device_code', 'client_id'])
SC['DeviceToken'] = obj({'access_token': s(), 'token_type': s(const='Bearer'), 'expires_in': nullable(i()), 'token_id': UUID},
                        ['access_token', 'token_type'], 'The CLI\'s own API token, named "cli · <device_name>", 90 days (M3.11).')
SC['DeviceTokenError'] = obj({'error': enum(['authorization_pending', 'slow_down', 'access_denied', 'expired_token']),
                              'error_description': s()}, ['error'], 'RFC 8628 3.5 error response (OAuth shape, not problem+json, so standard CLIs work).')
SC['DeviceApproval'] = obj({'user_code': s(), 'device_name': nullable(s()), 'requested_at': TS, 'expires_at': TS,
                            'token_name': s(), 'token_lifetime_days': i(), 'projects': s(examples=['All your projects'])}, ['user_code', 'requested_at', 'expires_at'])

# ---------------------------------------------------------------- events
SC['EventEnvelope'] = obj({'type': ref('EventType'), 'at': TS, 'project_id': nullable(s(format='uuid')),
                           'data': {'description': 'By type: hello SseHello; notification.created Notification; resource.changed ResourceChanged; operation.updated Operation; incident.changed Incident; cluster.status ClusterStatus; session.expiring SseSessionExpiring; resync SseResync.',
                                    'anyOf': [ref(k) for k in ['SseHello', 'Notification', 'ResourceChanged', 'Operation', 'Incident', 'ClusterStatus', 'SseSessionExpiring', 'SseResync']]}},
                          ['type', 'at', 'data'],
                          'The JSON in each SSE data: field. The SSE event: field repeats type.')
SC['EventType'] = enum(['hello', 'notification.created', 'resource.changed', 'operation.updated', 'incident.changed',
                        'cluster.status', 'session.expiring', 'resync'],
                       'hello: after authorized notification replay and before live events. Refresh open lists on hello. notification.created: durable, carries an SSE id. All others carry no id and are not replayed.')
SC['ResourceChanged'] = obj({'resource_type': s(examples=['orb', 'volume', 'vpc', 'public_ip']), 'id': UUID, 'change': enum(['created', 'updated', 'deleted']),
                             'state': nullable(s('New observed state when it changed, e.g. running.')), 'etag': nullable(s())},
                            ['resource_type', 'id', 'change'], 'Tells open lists and pages to refetch one row (data of resource.changed).')

# ---------------------------------------------------------------- parameters
P = C['parameters']
def path_param(name, desc): P[name] = {'name': name.lower() if False else name_map[name], 'in': 'path', 'required': True, 'description': desc, 'schema': UUID}
name_map = {}
for key, pname, desc in [
    ('ProjectId', 'project', 'Project id.'), ('OrbId', 'orb', 'Orb id.'), ('SparkId', 'spark', 'Spark id.'), ('CubeId', 'cube', 'Cube id.'),
    ('VolumeId', 'volume', 'Volume id.'), ('SnapshotId', 'snapshot', 'Snapshot id.'), ('BackupId', 'backup', 'Backup id.'),
    ('DestinationId', 'destination', 'Backup destination id.'),
    ('VpcId', 'vpc', 'VPC id.'), ('SubnetId', 'subnet', 'Subnet id.'), ('PeeringId', 'peering', 'Peering id.'),
    ('SharedProjectId', 'shared_project', 'Id of the project the VPC is shared into.'), ('GroupId', 'group', 'Security group id.'),
    ('RuleId', 'rule', 'Security rule id.'), ('PublicIpId', 'public_ip', 'Pseudo public IP id.'), ('VipId', 'vip', 'Virtual IP id.'),
    ('RecordId', 'record', 'DNS record id.'), ('DashboardId', 'dashboard', 'Saved dashboard id.'), ('PolicyId', 'policy', 'Alert policy id.'), ('IncidentId', 'incident', 'Incident id.'),
    ('OperationId', 'operation', 'Operation id.'), ('AccountId', 'account', 'Account id.'), ('KeyId', 'key', 'SSH key id.'),
    ('TokenId', 'token', 'API token id.'), ('NodeId', 'node', 'Node id.'), ('PoolId', 'pool', 'Storage pool id.'),
    ('IpPoolId', 'ip_pool', 'IP pool id.'), ('RangeId', 'range', 'Reserved range id.'), ('SizeId', 'size', 'Size id.'),
    ('ReleaseId', 'release', 'Catalog release id.'), ('ImageId', 'image', 'Image id.'), ('RecipeId', 'recipe', 'Recipe id.'), ('DeviceId', 'device', 'Device id.'),
    ('UserId', 'user', 'Account id of the user.'), ('NicId', 'nic', 'Workload vNIC ID.'), ('HostnameId', 'hostname', 'Published hostname id.')]:
    name_map[key] = pname
    P[key] = {'name': pname, 'in': 'path', 'required': True, 'description': desc, 'schema': UUID}
P['UserCode'] = {'name': 'user_code', 'in': 'path', 'required': True, 'schema': s(examples=['KQ7F-2M9X'])}
P['PageSize'] = {'name': 'page_size', 'in': 'query', 'description': 'Items per page; default 50, max 500.', 'schema': i(minimum=1, maximum=500, default=50)}
P['PageToken'] = {'name': 'page_token', 'in': 'query', 'description': 'next_page_token from the previous page. Other parameters must stay the same.', 'schema': s()}
P['OrderBy'] = {'name': 'order_by', 'in': 'query', 'description': 'Field and direction, e.g. "created_at desc" or "name". Default: created_at desc.', 'schema': s(pattern='^[a-z_]+( (asc|desc))?$')}
P['Q'] = {'name': 'q', 'in': 'query', 'description': 'Free-text filter on name, IP and label values (C1 "Filter by name, IP or label").', 'schema': s(maxLength=128)}
P['StateFilter'] = {'name': 'state', 'in': 'query', 'description': 'Comma-separated states, any of them (C4).', 'style': 'form', 'explode': False,
                    'schema': arr(ref('WorkloadState'))}
P['NodeFilter'] = {'name': 'node', 'in': 'query', 'description': 'Node id.', 'schema': UUID}
P['LabelFilter'] = {'name': 'label', 'in': 'query', 'description': 'key:value; repeat for AND.', 'schema': arr(s(pattern='^[a-z][a-z0-9_-]{0,62}:[a-z0-9_-]{0,63}$')), 'explode': True}
P['Since'] = {'name': 'since', 'in': 'query', 'description': 'Only items at or after this time.', 'schema': TS}
P['Until'] = {'name': 'until', 'in': 'query', 'description': 'Only items before this time.', 'schema': TS}
P['IfMatch'] = {'name': 'If-Match', 'in': 'header', 'description': 'ETag from a previous read; the write fails with 412 if the resource changed since (optimistic concurrency).', 'schema': s()}
P['RequiredIfMatch'] = {'name': 'If-Match', 'in': 'header', 'required': True, 'schema': STRONG_ETAG,
                        'description': 'Send the exact strong ETag from the previous read. Missing yields 428; stale yields 412. Wildcards and tag lists are invalid.'}
P['IfNoneMatch'] = {'name': 'If-None-Match', 'in': 'header', 'description': 'ETag; 304 when unchanged.', 'schema': s()}
P['IdempotencyKey'] = {'name': 'Idempotency-Key', 'in': 'header',
                       'description': 'Client-made unique key (UUID). For 24 h after commit, reauthorize and replay the same account, method, target and body without one-time secrets. Changed request returns 422 IDEMPOTENCY_KEY_REUSED. Secret-only results return 409 CONFLICT on replay. Dry runs never consume keys.',
                       'schema': s(maxLength=255)}
P['ValidateOnly'] = {'name': 'validate_only', 'in': 'query', 'description': 'Check quota, placement and every field without changing anything; returns 200 with the check result (AIP-163, like AWS DryRun).',
                     'schema': b(default=False)}
P['ProjectQuery'] = {'name': 'project', 'in': 'query', 'description': 'Project id.', 'schema': UUID}

# ---------------------------------------------------------------- headers & responses
C['headers']['ETag'] = {'description': 'Entity tag of the returned representation.', 'schema': s()}
C['headers']['Location'] = {'description': 'URL of the created resource, or of the Operation for 202.', 'schema': s()}
C['headers']['RetryAfter'] = {'description': 'Seconds.', 'schema': i()}
C['headers']['RequestId'] = {'description': 'Echoes X-Request-Id, or a new UUIDv7.', 'schema': s()}
R = C['responses']
PJ = 'application/problem+json'
def prob(desc, extra_headers=None):
    r = {'description': desc, 'headers': {'X-Request-Id': {'$ref': '#/components/headers/RequestId'}},
         'content': {PJ: {'schema': ref('Problem')}}}
    if extra_headers: r['headers'].update(extra_headers)
    return r
R['BadRequest'] = prob('INVALID_ARGUMENT: a field is missing or malformed. violations lists each one.')
R['Unauthorized'] = prob('UNAUTHENTICATED or SESSION_EXPIRED: no valid session cookie or bearer token.')
R['Forbidden'] = prob('PERMISSION_DENIED (role too low, T11) or CSRF_MISMATCH.')
R['NotFound'] = prob('NOT_FOUND. Also returned when the caller may not see the resource, so ids don\'t leak (T12).')
R['Conflict'] = prob('ALREADY_EXISTS, CONFLICT, RESOURCE_IN_USE, PROJECT_NOT_EMPTY, RANGE_OVERLAP, DEVICE_PINNED.')
R['PreconditionFailed'] = prob('PRECONDITION_FAILED: If-Match did not match the current ETag.')
R['PreconditionRequired'] = prob('PRECONDITION_REQUIRED: the required If-Match header is missing.')
R['Unprocessable'] = prob('QUOTA_EXCEEDED, NO_CAPACITY, POOL_FULL, RANGE_RESERVED, RESIZE_NEEDS_STOP, UNSUPPORTED_RECORD_TYPE, UNSAFE_LEASE_TIMING, IDEMPOTENCY_KEY_REUSED, FAILED_PRECONDITION: the request is well formed but breaks a rule.')
R['TooMany'] = prob('RATE_LIMITED.', {'Retry-After': {'$ref': '#/components/headers/RetryAfter'}})
R['Unavailable'] = prob('CLUSTER_READ_ONLY (no quorum, D-97; reads still work), NOT_LEADER (during a leader change) or UNAVAILABLE.',
                        {'Retry-After': {'$ref': '#/components/headers/RetryAfter'}})
R['ServerError'] = prob('INTERNAL (500) or DEADLINE_EXCEEDED (504): something failed inside Nephos or Strata. Retry mutations automatically only with a supported key and replay policy.')
R['NotModified'] = {'description': 'Not modified (If-None-Match matched).'}
R['NoContent'] = {'description': 'Done.'}
R['Accepted'] = {'description': 'Accepted: Strata does the work. Follow the Operation.',
                 'headers': {'Location': {'$ref': '#/components/headers/Location'}},
                 'content': {'application/json': {'schema': ref('Operation')}}}

C['securitySchemes'] = {
    'session': {'type': 'apiKey', 'in': 'cookie', 'name': 'nephos_session',
                'description': 'MVP 1. HttpOnly, Secure, SameSite=Lax cookie set by POST /auth/login or the OIDC callback; 12 h sliding, 7 days max. Unsafe methods also need X-CSRF-Token (double submit with the nephos_csrf cookie).'},
    'token': {'type': 'http', 'scheme': 'bearer', 'bearerFormat': 'nph_<32 base62>',
              'description': 'MVP 3. API tokens (H-42, D-106) and the CLI\'s token. No CSRF header needed.'},
}

# ---------------------------------------------------------------- operations builder
PATHS = {}
TAGS = []
def tag(name, desc, mvp=1):
    TAGS.append({'name': name, 'description': desc + ('' if mvp == 1 else f' (MVP {mvp})')})

STD_ERR = ['400', '401', '403', '404', '429']
ERRMAP = {'400': 'BadRequest', '401': 'Unauthorized', '403': 'Forbidden', '404': 'NotFound', '409': 'Conflict', '412': 'PreconditionFailed',
          '422': 'Unprocessable', '428': 'PreconditionRequired', '429': 'TooMany', '503': 'Unavailable', '304': 'NotModified'}

def json_body(schema, desc=None, merge=False):
    ct = 'application/merge-patch+json' if merge else 'application/json'
    rb = {'required': True, 'content': {ct: {'schema': schema}}}
    if desc: rb['description'] = desc
    return rb

def op(method, path, op_id, summary, tags, *, mvp=1, role='viewer', params=(), body=None, ok=None, ok_code='200',
       lro=False, create=False, idem=False, etag_read=False, etag_write=False, require_if_match=False, list_of=None, extra_errors=(), db=(), ui=(),
       strata=(), desc=None, security=None, validate=False, write=None, ok_desc=None, extra_responses=None):
    if write is None:
        write = method in ('post', 'put', 'patch', 'delete')
    o = {'operationId': op_id, 'summary': summary, 'tags': tags, 'x-mvp': mvp, 'x-min-role': role}
    if desc: o['description'] = desc
    o['x-write'] = write
    tables = list(db)
    if op_id in {'createOrb', 'resizeOrb', 'moveOrb', 'retryOrb', 'createSpark', 'createCube'}:
        tables.append('v_node_commitment')
    if op_id in {'checkPlacement', 'createOrb', 'moveOrb', 'retryOrb', 'createSpark', 'createCube',
                 'createVolume', 'growVolume', 'listStoragePools', 'updateStoragePool'}:
        tables.append('v_pool_commitment')
    if lro and 'job' not in tables:
        tables.append('job')
    if op_id in {'listOrbs', 'getOrb', 'createOrb', 'updateOrb', 'deleteOrb'}:
        tables.extend(t for t in ('device', 'workload_label') if t not in tables)
    if tables: o['x-db'] = tables
    if ui: o['x-ui'] = list(ui)
    if strata: o['x-strata'] = list(strata)
    if lro: o['x-lro'] = True
    ps = []
    if '{project}' in path: ps.append(pref('ProjectId'))
    for key, pname in name_map.items():
        if key == 'ProjectId': continue
        if '{' + pname + '}' in path: ps.append(pref(key))
    if '{user_code}' in path: ps.append(pref('UserCode'))
    if list_of:
        ps += [pref('PageSize'), pref('PageToken'), pref('OrderBy')]
    ps += list(params)
    if idem or create or (lro and method == 'post'):
        ps.append(pref('IdempotencyKey'))
        o.setdefault('x-db', []).append('idempotency_key')
    if require_if_match: ps.append(pref('RequiredIfMatch'))
    elif etag_write: ps.append(pref('IfMatch'))
    if etag_read: ps.append(pref('IfNoneMatch'))
    if validate: ps.append(pref('ValidateOnly'))
    if ps: o['parameters'] = ps
    if body is not None: o['requestBody'] = body
    resp = {}
    if list_of:
        lname = list_of + 'List'
        if lname not in SC:
            SC[lname] = {'allOf': [ref('Page'), obj({'items': arr(ref(list_of))}, ['items'])]}
        resp['200'] = {'description': 'One page of results.', 'content': {'application/json': {'schema': ref(lname)}}}
    elif lro:
        if ok is not None:
            resp['202'] = {'description': ok_desc or 'Accepted: the Operation runs; the body also holds the resource as it stands now.',
                           'headers': {'Location': {'$ref': '#/components/headers/Location'}},
                           'content': {'application/json': {'schema': ok}}}
        else:
            resp['202'] = rref('Accepted')
    elif ok is not None:
        r = {'description': ok_desc or ('Created.' if ok_code == '201' else 'OK.'), 'content': {'application/json': {'schema': ok}}}
        if ok_code == '201': r['headers'] = {'Location': {'$ref': '#/components/headers/Location'}, 'ETag': {'$ref': '#/components/headers/ETag'}}
        elif etag_read or etag_write or require_if_match: r['headers'] = {'ETag': {'$ref': '#/components/headers/ETag'}}
        resp[ok_code] = r
    else:
        resp['204'] = rref('NoContent')
    if validate:
        resp['200'] = {'description': 'validate_only=true: the check result; nothing changed.', 'content': {'application/json': {'schema': ref('PlacementCheck')}}}
    if extra_responses: resp.update(extra_responses)
    errs = list(STD_ERR)
    if etag_read: errs.append('304')
    if write:
        errs += ['409', '422', '503']
    if etag_write or require_if_match: errs.append('412')
    if require_if_match: errs.append('428')
    errs += list(extra_errors)
    if security == []:
        errs = [e for e in errs if e not in ('401', '403')]
    for e in sorted(set(errs)):
        resp.setdefault(e, rref(ERRMAP[e]))
    resp.setdefault('default', rref('ServerError'))
    o['responses'] = resp
    if security is not None: o['security'] = security
    PATHS.setdefault(path, {})[method] = o
    return o

def crud(base, item, res, tagname, *, schema, create_schema=None, update_schema=None, mvp=1, role_read='viewer', role_write='member',
         db=(), ui_list=(), ui_create=(), ui_get=(), ui_update=(), ui_delete=(), list_params=(), create_lro=False, delete_lro=False,
         no_update=False, no_delete=False, no_create=False, strata_create=(), strata_delete=(), plural=None, desc_delete=None):
    plural = plural or res + 's'
    label = {'SshKey': 'SSH key', 'AlertPolicy': 'alert policy', 'ReservedRange': 'reserved range', 'IpPool': 'IP pool'}.get(res, res.lower())
    labels = {'SshKey': 'SSH keys', 'AlertPolicy': 'alert policies', 'ReservedRange': 'reserved ranges', 'IpPool': 'IP pools'}.get(res, plural.lower())
    op('get', base, f'list{plural}', f'List {labels}', [tagname], mvp=mvp, role=role_read, list_of=schema, params=list_params, db=db, ui=ui_list)
    if not no_create and create_schema:
        if create_lro:
            op('post', base, f'create{res}', f'Create {"an" if label[0] in "aeiouAEIOU" or label.startswith("SSH") else "a"} {label}', [tagname], mvp=mvp, role=role_write, body=json_body(ref(create_schema)),
               lro=True, ok=ref('CreateResult'), db=db, ui=ui_create, strata=strata_create)
        else:
            op('post', base, f'create{res}', f'Create {"an" if label[0] in "aeiouAEIOU" or label.startswith("SSH") else "a"} {label}', [tagname], mvp=mvp, role=role_write, body=json_body(ref(create_schema)),
               ok=ref(schema), ok_code='201', create=True, db=db, ui=ui_create)
    op('get', item, f'get{res}', f'Get {"an" if label[0] in "aeiouAEIOU" or label.startswith("SSH") else "a"} {label}', [tagname], mvp=mvp, role=role_read, ok=ref(schema), etag_read=True, db=db, ui=ui_get)
    if not no_update and update_schema:
        op('patch', item, f'update{res}', f'Update {"an" if label[0] in "aeiouAEIOU" or label.startswith("SSH") else "a"} {label}', [tagname], mvp=mvp, role=role_write,
           body=json_body(ref(update_schema), merge=True), ok=ref(schema), etag_write=True, db=db, ui=ui_update)
    if not no_delete:
        if delete_lro:
            op('delete', item, f'delete{res}', f'Delete {"an" if label[0] in "aeiouAEIOU" or label.startswith("SSH") else "a"} {label}', [tagname], mvp=mvp, role=role_write, lro=True, etag_write=True,
               db=db, ui=ui_delete, strata=strata_delete, desc=desc_delete)
        else:
            op('delete', item, f'delete{res}', f'Delete {"an" if label[0] in "aeiouAEIOU" or label.startswith("SSH") else "a"} {label}', [tagname], mvp=mvp, role=role_write, etag_write=True, db=db, ui=ui_delete, desc=desc_delete)

PUB = []  # security: [] for public endpoints

# ================================================================ AUTH
tag('Auth', 'Sign-in, sessions and the CLI\'s browser sign-in. Local sign-in works independently of SSO (H-30); OIDC is another way in (D-75).')
op('get', '/auth/config', 'getAuthConfig', 'What the sign-in page shows', ['Auth'], role='public', ok=ref('AuthConfig'), security=PUB, ui=['G1', 'G14'], db=['cluster_settings', 'sso_provider'])
op('post', '/auth/login', 'login', 'Sign in with a local password', ['Auth'], role='public', body=json_body(ref('LoginRequest')), security=PUB,
   ok=ref('Session'), ok_desc='Signed in. Sets the nephos_session and nephos_csrf cookies.', db=['v_password_login', 'session'], ui=['G1', 'G2'],
   extra_responses={'401': prob('UNAUTHENTICATED: incorrect username or password. Use the same message for both.')},
   desc='Use v_password_login regardless of account origin. Unknown user, disabled account, SSO-only policy and wrong password all return 401 with the same message (G2). Failed attempts are rate limited per username and per IP (429).')
op('post', '/auth/logout', 'logout', 'Sign out', ['Auth'], role='self', db=['session'], ui=['G13'])
op('get', '/auth/session', 'getSession', 'The current session and its CSRF token', ['Auth'], role='self', ok=ref('Session'), db=['session'], ui=['T13'], write=False)
op('get', '/auth/oidc/authorize', 'startOidc', 'Start SSO sign-in (redirect to the provider)', ['Auth'], role='public', security=PUB, write=False,
   params=[{'name': 'return_to', 'in': 'query', 'schema': s('Dashboard path to land on; same origin only.')}],
   extra_responses={'302': {'description': 'Redirect to the provider with state, nonce and PKCE (S256).'}}, ui=['G1'], db=['sso_identity'],
   desc='Authorization code flow with PKCE. Nephos maps (issuer, sub) to an account (sso_identity); it never reads groups (D-75).')
PATHS['/auth/oidc/authorize']['get']['responses'].pop('204', None)
op('get', '/auth/oidc/callback', 'finishOidc', 'SSO callback from the provider', ['Auth'], role='public', security=PUB, write=True,
   params=[{'name': 'code', 'in': 'query', 'required': True, 'schema': s()}, {'name': 'state', 'in': 'query', 'required': True, 'schema': s()}],
   extra_responses={'302': {'description': 'Complete ordinary sign-in or return to Profile after linking or reauthentication.'}},
   ui=['G1', 'G2', 'G14'], db=['account', 'sso_provider', 'sso_identity', 'v_sso_login', 'session', 'local_credential'],
   desc='Validate issuer, subject, audience, nonce, PKCE and single-use state. Never match by email. '
        'For link or password setup require the original active browser session and account bound to state. '
        'Never fall back to ordinary sign-in. Link atomically only if both sides are free, otherwise return 409. '
        'For setup require a fresh provider authentication matching the linked issuer and subject. '
        'Set a short-lived, single-use Secure HttpOnly SameSite=Strict setup cookie bound to that session and identity, scoped to /api/v1/me/password. '
        'Recheck policy and quorum before committing. Preserve the account ID and all project roles.')
PATHS['/auth/oidc/callback']['get']['responses'].pop('204', None)

tag('CLI sign-in', 'OAuth 2.0 Device Authorization Grant (RFC 8628) for nephos login', 3)
op('post', '/auth/device/code', 'requestDeviceCode', 'CLI: start a browser sign-in', ['CLI sign-in'], mvp=3, role='public', security=PUB,
   body={'required': True, 'content': {'application/x-www-form-urlencoded': {'schema': ref('DeviceCodeRequest')}}}, ok=ref('DeviceCode'), ui=['M3.10'],
   desc='Pending requests live in memory on the leader for 10 minutes; after a leader change the CLI simply starts again.')
op('post', '/auth/device/token', 'pollDeviceToken', 'CLI: poll for its token', ['CLI sign-in'], mvp=3, role='public', security=PUB,
   body={'required': True, 'content': {'application/x-www-form-urlencoded': {'schema': ref('DeviceTokenRequest')}}}, ok=ref('DeviceToken'),
   extra_responses={'400': {'description': 'RFC 8628 error: authorization_pending, slow_down, access_denied or expired_token.',
                            'content': {'application/json': {'schema': ref('DeviceTokenError')}}}}, db=['api_token'], ui=['M3.11'])
op('get', '/auth/device/{user_code}', 'getDeviceApproval', 'What the approval page shows', ['CLI sign-in'], mvp=3, role='self', ok=ref('DeviceApproval'), ui=['M3.11'], write=False)
op('post', '/auth/device/{user_code}/approve', 'approveDevice', 'Approve the CLI sign-in', ['CLI sign-in'], mvp=3, role='self', db=['api_token'], ui=['M3.11'])
op('post', '/auth/device/{user_code}/deny', 'denyDevice', 'Cancel the CLI sign-in', ['CLI sign-in'], mvp=3, role='self', ui=['M3.11'])

# ================================================================ ACCOUNT
tag('Account', 'The signed-in account: profile, time zone, password, SSH keys.')
op('get', '/me', 'getMe', 'Get my account', ['Account'], role='self', ok=ref('Me'), etag_read=True, db=['account', 'local_credential', 'sso_identity', 'v_account_project_limit'], ui=['G13', 'G14', 'G3', 'G5'])
op('patch', '/me', 'updateMe', 'Update my email or time zone', ['Account'], role='self', body=json_body(ref('MeUpdate'), merge=True), ok=ref('Me'), etag_write=True, db=['account'], ui=['G14'])
method_tables = ['account', 'local_credential', 'sso_identity', 'sso_provider', 'session']
op('post', '/me/sso/link', 'linkMySso', 'Link SSO to my account', ['Account'], role='self',
   body=json_body(ref('PasswordProof')), ok=ref('SsoRedirect'), db=method_tables, ui=['G14'],
   desc='Verify the current password and require an unlinked person. Start OIDC with fresh authentication, PKCE and single-use session-bound link state. Complete in finishOidc.')
op('post', '/me/sso/unlink', 'unlinkMySso', 'Unlink SSO', ['Account'], role='self',
   body=json_body(ref('PasswordProof')), db=method_tables, ui=['G14'],
   desc='Verify the current password. Require a usable local password and no SSO-only policy. Remove the binding and end other sessions atomically.')
op('post', '/me/password/authorize', 'authorizeMyPassword', 'Verify SSO before adding a password', ['Account'], role='self',
   ok=ref('SsoRedirect'), db=method_tables, ui=['G14'],
   desc='Require a linked person without a password or SSO-only policy. Start fresh OIDC authentication with PKCE and single-use session-bound setup state. Complete in finishOidc.')
op('post', '/me/password', 'changeMyPassword', 'Set or change my local password', ['Account'], role='self',
   body=json_body(ref('PasswordChange')), db=method_tables, ui=['G14'],
   desc='Require current_password for changes. Require first_password=true and the setup cookie for initial setup only. Atomically check and consume the proof, reject IAM or SSO-only, store the hash and end other sessions. Keep the SSO binding.')
crud('/me/ssh-keys', '/me/ssh-keys/{key}', 'SshKey', 'Account', schema='SshKey', create_schema='SshKeyCreate', role_read='self', role_write='self',
     db=['ssh_key'], ui_list=['G15', 'C6'], ui_create=['G16'], ui_get=['G15'], ui_delete=['G15'], no_update=True)
op('get', '/accounts', 'searchAccounts', 'Find accounts to add as members', ['Account'], role='self', list_of='AccountSummary', params=[pref('Q')], db=['account'], ui=['O11'],
   desc='Any signed-in user; returns only the summary fields. SSO users appear after their first sign-in.')

# ================================================================ PROJECTS
tag('Projects', 'Projects, members, quotas and the project dashboard (H-35, H-37, D-66, D-77).')
op('get', '/projects', 'listProjects', 'List my projects', ['Projects'], role='self', list_of='Project', params=[pref('Q'),
   {'name': 'all', 'in': 'query', 'description': 'Admins: every project.', 'schema': b(default=False)}], db=['project', 'project_member'], ui=['G3', 'G9'])
op('post', '/projects', 'createProject', 'Create a project', ['Projects'], role='self', body=json_body(ref('ProjectCreate')), ok=ref('Project'), ok_code='201', create=True,
   db=['project', 'project_member', 'v_account_project_limit', 'cluster_settings'], ui=['G4', 'G5'],
   desc='The caller becomes owner. 403 PROJECT_CREATION_DISABLED when only admins may create (H-37); 422 PROJECT_LIMIT_REACHED over the per-user limit (D-66).')
op('get', '/projects/{project}', 'getProject', 'Get a project', ['Projects'], ok=ref('Project'), etag_read=True, db=['project'], ui=['O15'])
op('patch', '/projects/{project}', 'updateProject', 'Rename or describe a project', ['Projects'], role='owner', body=json_body(ref('ProjectUpdate'), merge=True), ok=ref('Project'), etag_write=True, db=['project'], ui=['O15'])
op('delete', '/projects/{project}', 'deleteProject', 'Delete an empty project', ['Projects'], role='owner', etag_write=True, db=['project'], ui=['O15', 'O16'],
   desc='409 PROJECT_NOT_EMPTY while it has workloads, volumes, VPCs or backups (O15). Final.')
op('get', '/projects/{project}/summary', 'getProjectSummary', 'Everything the project dashboard shows', ['Projects'], ok=ref('ProjectSummary'),
   db=['workload_status', 'v_project_usage', 'v_effective_quota', 'alert', 'audit_event'], ui=['G6', 'G17', 'M2.7'])
op('get', '/projects/{project}/members', 'listMembers', 'List members', ['Projects'], list_of='Member', params=[{'name': 'role', 'in': 'query', 'schema': ref('Role')}], db=['project_member'], ui=['O10', 'M3.8'])
op('post', '/projects/{project}/members', 'addMember', 'Add a member', ['Projects'], role='owner', body=json_body(ref('MemberCreate')), ok=ref('Member'), ok_code='201', create=True, db=['project_member'], ui=['O11'])
op('patch', '/projects/{project}/members/{account}', 'changeMemberRole', 'Change a member\'s role', ['Projects'], role='owner', body=json_body(ref('MemberUpdate'), merge=True), ok=ref('Member'), etag_write=True, db=['project_member'], ui=['O12'],
   desc='422 FAILED_PRECONDITION if this would leave the project with no owner.')
op('delete', '/projects/{project}/members/{account}', 'removeMember', 'Remove a member', ['Projects'], role='owner', db=['project_member'], ui=['O12'])
op('get', '/projects/{project}/quotas', 'getQuotas', 'Usage against caps', ['Projects'], ok=ref('Quotas'), etag_read=True, db=['v_project_usage', 'v_effective_quota'], ui=['O13', 'M2.14', 'C5'])
op('patch', '/projects/{project}/quotas', 'setQuotas', 'Set the project\'s caps', ['Projects'], role='owner', body=json_body(ref('QuotaCaps'), merge=True), ok=ref('Quotas'), etag_write=True, db=['project_quota'], ui=['O14'])
op('get', '/projects/{project}/placement-candidates', 'checkPlacement', 'Which nodes fit a size', ['Projects'], ok=ref('PlacementCheck'),
   params=[{'name': 'millivcpu', 'in': 'query', 'required': True, 'schema': CPU}, {'name': 'ram_mib', 'in': 'query', 'required': True, 'schema': i(minimum=1)},
           {'name': 'pool_id', 'in': 'query', 'schema': UUID},
           {'name': 'disk_gib', 'in': 'query', 'schema': i(minimum=0)}, {'name': 'ip_pool', 'in': 'query', 'schema': UUID}, {'name': 'device', 'in': 'query', 'schema': UUID}],
   db=['v_node_commitment', 'cluster_settings', 'ip_pool_node', 'device'], ui=['C5', 'C7', 'S2'],
   desc='Runs the placement filter N\' and the quota check without reserving capacity. A disk must fit one eligible pool on the node. Supplying pool_id restricts the check to that storage pool.')

# ================================================================ CATALOG (read)
tag('Catalog', 'Sizes, images, recipes and devices a project can use.')
op('get', '/sizes', 'listSizes', 'List sizes', ['Catalog'], role='self', list_of='Size', db=['size'], ui=['C5', 'C26'])
op('get', '/images', 'listImages', 'List images', ['Catalog'], role='self', list_of='Image', params=[pref('Q'), {'name': 'spark_ready', 'in': 'query', 'schema': b()}], desc='Return only enabled, ready versions. New workload requests enforce the same rule.', db=['image'], ui=['C5', 'C32', 'M2.9'])
op('get', '/images/{image}', 'getImage', 'Get an image', ['Catalog'], role='self', ok=ref('Image'), etag_read=True, db=['image'], ui=['C32'])
op('get', '/recipes', 'listRecipes', 'List recipes and their versions', ['Catalog'], role='self', list_of='Recipe', db=['recipe'], ui=['C7', 'C8'])
op('get', '/rule-presets', 'listRulePresets', 'List security group presets', ['Catalog'], role='self', list_of='RulePreset', db=['rule_preset', 'rule_preset_rule'], ui=['N7', 'C6'])
op('get', '/ip-pools', 'listIpPools', 'List pseudo public IP pools', ['Catalog'], role='self', list_of='IpPool', db=['ip_pool', 'ip_pool_node'], ui=['C6', 'N9'])
op('get', '/nodes', 'listNodesSummary', 'List nodes (summary for pickers)', ['Catalog'], role='self', list_of='NodeSummary', db=['node', 'v_node_commitment'], ui=['C7', 'C27', 'S2', 'C4'])
op('get', '/storage-pools', 'listPoolsSummary', 'List storage pools (for Create volume)', ['Catalog'], role='self', list_of='StoragePool', params=[pref('NodeFilter')], db=['storage_pool'], ui=['S2'])
op('get', '/projects/{project}/devices', 'listProjectDevices', 'Devices assigned to the project', ['Catalog'], list_of='Device', db=['device', 'v_device_state'], ui=['C33', 'C7', 'C8'])

# ================================================================ ORBS
tag('Orbs', 'Orbs: VMs on Cloud Hypervisor (D-08). Creates and state changes return an Operation.')
WL_LIST_PARAMS = [pref('Q'), pref('StateFilter'), pref('NodeFilter'), pref('LabelFilter')]
op('get', '/projects/{project}/orbs', 'listOrbs', 'List Orbs', ['Orbs'], list_of='Orb', params=WL_LIST_PARAMS, db=['workload', 'workload_status', 'nic', 'public_ip'], ui=['C1', 'C4', 'T7', 'T8', 'T9'])
op('post', '/projects/{project}/orbs', 'createOrb', 'Create an Orb', ['Orbs'], role='member', body=json_body(ref('OrbCreate')), lro=True, ok=ref('CreateResult'), validate=True,
   db=['workload', 'workload_recipe', 'workload_ssh_key', 'volume', 'nic', 'nic_security_group', 'public_ip', 'vpc', 'subnet', 'job'],
   ui=['C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11'], strata=['OrderService.Apply'],
   desc='Checks the quota first (H-35), then places (H-29, D-49, D-109), saves the spec through Raft (D-61) and orders Strata. Refuses rather than queues: 422 QUOTA_EXCEEDED or NO_CAPACITY with every violation listed (C9). With ssh.generate return the private key only on first success (C10). Persist only the sanitized result. Replay the original operation and resource without generated_private_key. Never generate a replacement on retry.')
op('get', '/projects/{project}/orbs/{orb}', 'getOrb', 'Get an Orb', ['Orbs'], ok=ref('Orb'), etag_read=True, db=['workload', 'workload_status', 'volume'], ui=['C12', 'C29', 'C30', 'C31', 'S21'],
   desc='Returns the Orb, its attached root and data volume IDs and their current delete_with_workload values from the same committed snapshot. The strong ETag changes when that attachment set or any of those policies change.')
op('patch', '/projects/{project}/orbs/{orb}', 'updateOrb', 'Rename, edit labels or detach device', ['Orbs'], role='member', body=json_body(ref('OrbUpdate'), merge=True), ok=ref('Orb'), etag_write=True, db=['workload', 'device', 'workload_status'], ui=['C12'], desc='Detach with device: null only for a confirmed stopped Orb with no competing operation. Otherwise 409 RESOURCE_IN_USE. Check If-Match and atomically clear the attachment, retain project assignment and advance generation.')
op('delete', '/projects/{project}/orbs/{orb}', 'deleteOrb', 'Delete an Orb', ['Orbs'], role='member', lro=True, require_if_match=True,
   body=json_body(ref('DeleteOrbRequest')), db=['workload', 'volume', 'public_ip'], ui=['C29'], strata=['OrderService.Apply'],
   desc='Send the getOrb ETag for the reviewed attachment set and each delete_with_workload policy. Check that snapshot, reject any keep ID outside the attachment set and freeze the resulting detach and delete decisions when admitting the operation. Reject missing input or stale review before dispatch. A cut-off node applies the accepted decision when it reconnects (H-11).')
for verb, summ, ui, req, d in [
    ('start', 'Start an Orb', ['C2', 'C3'], None, 'Sets desired_power = running.'),
    ('stop', 'Stop an Orb', ['C2', 'C25'], 'StopRequest', 'Graceful ACPI shutdown, forced off after timeout_s (C25).'),
    ('restart', 'Restart an Orb', ['C2'], 'StopRequest', 'Stop then start in one Operation.'),
    ('retry', 'Retry a failed create', ['C31'], 'RetryRequest', 'Only when state = failed.')]:
    op('post', f'/projects/{{project}}/orbs/{{orb}}/{verb}', f'{verb}Orb', summ, ['Orbs'], role='member', lro=True, etag_write=True,
       body=json_body(ref(req)) if req else None, db=['workload', 'job'], ui=ui, strata=['OrderService.Apply'], desc=d)
op('post', '/projects/{project}/orbs/{orb}/resize', 'resizeOrb', 'Resize an Orb', ['Orbs'], role='member', lro=True, etag_write=True, body=json_body(ref('ResizeRequest')),
   validate=False, db=['workload', 'job'], ui=['C26'], strata=['OrderService.Apply', 'OrderService.RunTask'],
   params=[{'name': 'validate_only', 'in': 'query', 'description': 'Return the ResizePlan only.', 'schema': b(default=False)}],
   extra_responses={'200': {'description': 'validate_only=true: the plan.', 'content': {'application/json': {'schema': ref('ResizePlan')}}}},
   desc='Live inside the boot headroom (c ≤ c\' ≤ c_max, r ≤ r\' ≤ r + r_hot, H-46, D-50); past it needs allow_restart; shrinking needs the Orb stopped (422 RESIZE_NEEDS_STOP). Without free RAM: refused, or a cold move with allow_cold_move (D-71).')
op('post', '/projects/{project}/orbs/{orb}/move', 'moveOrb', 'Move an Orb to another node (cold)', ['Orbs'], role='member', lro=True, etag_write=True, body=json_body(ref('MoveRequest')),
   params=[{'name': 'validate_only', 'in': 'query', 'description': 'Return the MovePlan only.', 'schema': b(default=False)}],
   extra_responses={'200': {'description': 'validate_only=true: targets, copy size and downtime.', 'content': {'application/json': {'schema': ref('MovePlan')}}}},
   db=['workload', 'job'], ui=['C27', 'C28'], strata=['ClusterService.GetStatus', 'OrderService.RunTask'],
   desc='D-71: stop, pull the base image on the target, ship the thin layer, start. Refused without quorum (503 CLUSTER_READ_ONLY, D-97), with a device attached (409 DEVICE_PINNED, H-47), or to a node outside the public IP pool (422).')
op('post', '/projects/{project}/orbs/{orb}/snapshots', 'takeOrbSnapshot', 'Snapshot an Orb\'s disks', ['Orbs', 'Snapshots'], role='member', lro=True,
   body=json_body(ref('TakeSnapshotRequest')), db=['snapshot'], ui=['C2', 'C23'], strata=['OrderService.RunTask'],
   desc='One snapshot per chosen volume, same name. The Orb keeps running. Blocked at the effective pool threshold (H-36).')
op('get', '/projects/{project}/orbs/{orb}/ssh-config', 'getOrbSshConfig', 'Download an SSH config entry', ['Orbs'], write=False,
   extra_responses={'200': {'description': 'A Host block for ~/.ssh/config. Contains connection settings only, independent of the selected SSH methods.', 'content': {'text/plain': {'schema': s()}}}}, db=['workload', 'public_ip', 'image'], ui=['C13'])
op('patch', '/projects/{project}/orbs/{orb}/interfaces/{nic}', 'updateOrbInterface', 'Change an Orb\'s security groups', ['Orbs'], role='member',
   body=json_body(ref('InterfaceUpdate'), merge=True), ok=ref('Interface'), etag_write=True, db=['nic_security_group'], ui=['C22'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/orbs/{orb}/console', 'openOrbConsole', 'Serial console (WebSocket)', ['Orbs'], role='viewer', write=False,
   params=[{'name': 'read_only', 'in': 'query', 'description': 'Viewers and the Creating page (C11) watch output only.', 'schema': b(default=False)}],
   extra_responses={'101': {'description': 'Switching protocols to WebSocket (subprotocol nephos.console.v1). Binary frames carry raw serial bytes both ways; text frames carry JSON control messages: {"type":"resize","cols","rows"}, {"type":"break"}, {"type":"ctrl_alt_del"}, {"type":"replay","bytes":65536}. The server sends {"type":"status","state":...} on changes.'}},
   ui=['C19', 'C20', 'C11'], strata=['ConsoleService.Attach'], db=['workload'],
   desc='H-38. Nephos bridges the WebSocket to Strata\'s bidirectional stream. Console access is independent of SSH methods and console_autologin. Managed images provide serial autologin. Custom images retain their own guest prompt. An unknown legacy policy gives no autologin guarantee. Nephos only relays guest output and authorized input. Force read_only for viewers and pending or creating Orbs regardless of client flags. Require current member access and a single writer for input. Reject input and guest controls on read-only streams. Close on lost authorization.')
PATHS['/projects/{project}/orbs/{orb}/console']['get']['responses'].pop('204', None)
PATHS['/projects/{project}/orbs/{orb}/ssh-config']['get']['responses'].pop('204', None)

# ================================================================ SPARKS / CUBES (MVP 2)
tag('Sparks', 'Sparks: microVMs on Cloud Hypervisor', 2)
op('get', '/projects/{project}/sparks', 'listSparks', 'List Sparks', ['Sparks'], mvp=2, list_of='Spark', params=WL_LIST_PARAMS, db=['workload', 'workload_status'], ui=['M2.8'])
op('post', '/projects/{project}/sparks', 'createSpark', 'Create a Spark', ['Sparks'], mvp=2, role='member', body=json_body(ref('SparkCreate')), lro=True, ok=ref('CreateResult'), validate=True,
   db=['workload', 'nic', 'volume', 'job'], ui=['M2.9'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/sparks/{spark}', 'getSpark', 'Get a Spark', ['Sparks'], mvp=2, ok=ref('Spark'), etag_read=True, db=['workload'], ui=['M2.10'])
op('patch', '/projects/{project}/sparks/{spark}', 'updateSpark', 'Rename a Spark', ['Sparks'], mvp=2, role='member',
   body=json_body(ref('SparkUpdate'), merge=True), ok=ref('Spark'), etag_write=True, db=['workload'], ui=['M2.10'])
op('delete', '/projects/{project}/sparks/{spark}', 'deleteSpark', 'Delete a Spark', ['Sparks'], mvp=2, role='member', lro=True, etag_write=True, db=['workload'], ui=['M2.10'], strata=['OrderService.Apply'])
for verb in ['start', 'stop']:
    op('post', f'/projects/{{project}}/sparks/{{spark}}/{verb}', f'{verb}Spark', f'{verb.capitalize()} a Spark', ['Sparks'], mvp=2, role='member', lro=True, etag_write=True,
       body=json_body(ref('StopRequest')) if verb == 'stop' else None, db=['workload'], ui=['M2.10'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/sparks/{spark}/console', 'openSparkConsole', 'Spark console (WebSocket)', ['Sparks'], mvp=2, role='member', write=False,
   extra_responses={'101': {'description': 'Same protocol as the Orb console.'}}, ui=['M2.10'], strata=['ConsoleService.Attach'])
PATHS['/projects/{project}/sparks/{spark}/console']['get']['responses'].pop('204', None)
op('get', '/projects/{project}/sparks/{spark}/output', 'streamSparkOutput', 'Follow a Spark\'s command output (SSE)', ['Sparks'], mvp=2, write=False,
   params=[{'name': 'follow', 'in': 'query', 'schema': b(default=True)}],
   extra_responses={'200': {'description': 'text/event-stream; event "line" with {"ts","stream":"stdout|stderr","text"}, event "exit" with {"code"}.',
                            'content': {'text/event-stream': {'schema': s()}}}}, ui=['M2.10'], strata=['ConsoleService.Logs'])
PATHS['/projects/{project}/sparks/{spark}/output']['get']['responses'].pop('204', None)

tag('Cubes', 'Cubes: containers on Podman (D-09)', 2)
op('get', '/projects/{project}/cubes', 'listCubes', 'List Cubes', ['Cubes'], mvp=2, list_of='Cube', params=WL_LIST_PARAMS, db=['workload', 'cube_spec', 'workload_status'], ui=['M2.11'])
op('post', '/projects/{project}/cubes', 'createCube', 'Create a Cube', ['Cubes'], mvp=2, role='member', body=json_body(ref('CubeCreate')), lro=True, ok=ref('CreateResult'), validate=True,
   db=['workload', 'cube_spec', 'nic', 'public_ip', 'job'], ui=['M2.12'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/cubes/{cube}', 'getCube', 'Get a Cube', ['Cubes'], mvp=2, ok=ref('Cube'), etag_read=True, db=['workload', 'cube_spec'], ui=['M2.13'])
op('patch', '/projects/{project}/cubes/{cube}', 'updateCube', 'Rename a Cube or edit labels', ['Cubes'], mvp=2, role='member', body=json_body(ref('CubeUpdate'), merge=True), ok=ref('Cube'), etag_write=True, db=['workload'], ui=['M2.13'])
op('delete', '/projects/{project}/cubes/{cube}', 'deleteCube', 'Delete a Cube', ['Cubes'], mvp=2, role='member', lro=True, etag_write=True, db=['workload'], ui=['M2.13'], strata=['OrderService.Apply'])
for verb in ['start', 'stop', 'restart']:
    op('post', f'/projects/{{project}}/cubes/{{cube}}/{verb}', f'{verb}Cube', f'{verb.capitalize()} a Cube', ['Cubes'], mvp=2, role='member', lro=True, etag_write=True,
       body=json_body(ref('StopRequest')) if verb != 'start' else None, db=['workload'], ui=['M2.13'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/cubes/{cube}/logs', 'getCubeLogs', 'Read or follow a Cube\'s logs', ['Cubes'], mvp=2, write=False,
   params=[pref('Since'), pref('Until'), {'name': 'filter', 'in': 'query', 'schema': s()}, {'name': 'follow', 'in': 'query', 'schema': b(default=False)},
           {'name': 'tail', 'in': 'query', 'schema': i(minimum=1, maximum=10000, default=1000)}],
   extra_responses={'200': {'description': 'follow=false: text/plain (Download). follow=true: text/event-stream, event "line" with {"ts","stream","text"}.',
                            'content': {'text/plain': {'schema': s()}, 'text/event-stream': {'schema': s()}}}}, ui=['M2.13'], strata=['ConsoleService.Logs'])
PATHS['/projects/{project}/cubes/{cube}/logs']['get']['responses'].pop('204', None)

# ================================================================ STORAGE
tag('Volumes', 'Root and data volumes on one node\'s thin pool (H-21, H-31, D-28, D-74).')
op('get', '/projects/{project}/volumes', 'listVolumes', 'List volumes', ['Volumes'], list_of='Volume', params=[pref('Q'), pref('NodeFilter'),
   {'name': 'attachment', 'in': 'query', 'schema': enum(['in_use', 'detached'])}, {'name': 'workload', 'in': 'query', 'schema': UUID}],
   db=['volume', 'volume_status', 'v_volume_attachment'], ui=['S1', 'C21'])
op('post', '/projects/{project}/volumes', 'createVolume', 'Create a volume', ['Volumes'], role='member', body=json_body(ref('VolumeCreate')), lro=True, ok=ref('CreateResult'), validate=True,
   db=['volume', 'job'], ui=['S2', 'S6', 'C21'], strata=['OrderService.Apply'], desc='Reject if the requested pool is blocked or lacks logical headroom (422 POOL_FULL, H-34, H-36). Counts against the disk cap.')
op('get', '/projects/{project}/volumes/{volume}', 'getVolume', 'Get a volume', ['Volumes'], ok=ref('Volume'), etag_read=True, db=['volume', 'volume_status'], ui=['S3'])
op('patch', '/projects/{project}/volumes/{volume}', 'updateVolume', 'Rename a volume or change delete-with-Orb', ['Volumes'], role='member', body=json_body(ref('VolumeUpdate'), merge=True), ok=ref('Volume'), etag_write=True, db=['volume'], ui=['S3', 'C21'])
op('delete', '/projects/{project}/volumes/{volume}', 'deleteVolume', 'Delete a detached volume', ['Volumes'], role='member', lro=True, etag_write=True, db=['volume'], ui=['S1'], strata=['OrderService.Apply'],
   desc='409 RESOURCE_IN_USE while attached. Its snapshots go with it.')
op('post', '/projects/{project}/volumes/{volume}/attach', 'attachVolume', 'Attach a volume', ['Volumes'], role='member', lro=True, etag_write=True, body=json_body(ref('AttachRequest')),
   db=['volume'], ui=['S4', 'C21'], strata=['OrderService.Apply'], desc='Hot attach to a running Orb on the same node (S4).')
op('post', '/projects/{project}/volumes/{volume}/detach', 'detachVolume', 'Detach a data volume', ['Volumes'], role='member', lro=True, etag_write=True, db=['volume'], ui=['S3'], strata=['OrderService.Apply'])
op('post', '/projects/{project}/volumes/{volume}/grow', 'growVolume', 'Grow a volume', ['Volumes'], role='member', lro=True, etag_write=True, body=json_body(ref('GrowRequest')),
   db=['volume'], ui=['S5', 'C21'], strata=['OrderService.Apply'], desc='Check the increase against free_disk_gib in the current pool. Reject shrink or insufficient space with 422.')

tag('Snapshots', 'Local copy-on-write snapshots (H-22).')
op('get', '/projects/{project}/snapshots', 'listSnapshots', 'List snapshots', ['Snapshots'], list_of='Snapshot',
   params=[{'name': 'volume', 'in': 'query', 'schema': UUID}, {'name': 'workload', 'in': 'query', 'schema': UUID}], db=['snapshot'], ui=['S6', 'C23'])
op('post', '/projects/{project}/volumes/{volume}/snapshots', 'createSnapshot', 'Snapshot one volume', ['Snapshots'], role='member', lro=True,
   body=json_body(obj({'name': s(maxLength=63)}, ['name'])), db=['snapshot'], ui=['S3'], strata=['OrderService.RunTask'])
op('get', '/projects/{project}/snapshots/{snapshot}', 'getSnapshot', 'Get a snapshot', ['Snapshots'], ok=ref('Snapshot'), etag_read=True, db=['snapshot'], ui=['S6'])
op('delete', '/projects/{project}/snapshots/{snapshot}', 'deleteSnapshot', 'Delete a snapshot', ['Snapshots'], role='member', lro=True, etag_write=True, db=['snapshot'], ui=['S6'], strata=['OrderService.RunTask'])
op('post', '/projects/{project}/snapshots/{snapshot}/rollback', 'rollbackSnapshot', 'Roll a volume back', ['Snapshots'], role='member', lro=True, etag_write=True,
   body={'required': False, 'content': {'application/json': {'schema': ref('RollbackRequest')}}}, db=['snapshot', 'workload'], ui=['S7'], strata=['OrderService.RunTask'],
   desc='Stops the Orb, rolls back, starts it again; can take a safety snapshot first (S7).')

tag('Backups', 'Opt-in backups per Orb to approved destinations (H-21, D-92 to D-96).')
op('get', '/projects/{project}/backup-policies', 'listBackupPolicies', 'List Orbs with backups on', ['Backups'], list_of='BackupPolicy', db=['backup_binding', 'backup_destination', 'backup_schedule', 'backup_policy_version', 'backup'], ui=['S8'])
op('get', '/projects/{project}/orbs/{orb}/backup-policy', 'getBackupPolicy', 'Get an Orb\'s backup policy', ['Backups'], ok=ref('BackupPolicyState'), etag_read=True,
   db=['workload', 'backup_binding', 'backup_destination', 'backup_schedule', 'backup_policy_version'], ui=['C12', 'S8', 'S9'],
   desc='Every visible Orb has a policy representation, including enabled: false before its first enablement. The ETag is scoped to the Orb and includes its persistent policy revision, which advances across enable, update and disable. 404 is reserved for a missing or inaccessible Orb.')
op('put', '/projects/{project}/orbs/{orb}/backup-policy', 'setBackupPolicy', 'Turn on or change backups', ['Backups'], role='member', body=json_body(ref('BackupPolicySet')),
   ok=ref('BackupPolicy'), require_if_match=True, idem=True,
   db=['workload', 'backup_binding', 'backup_destination', 'backup_schedule', 'backup_policy_version', 'backup', 'job'], ui=['S9', 'C3'],
   desc='Send the current getBackupPolicy ETag, including on first enablement. Check the revision and commit the policy and any immediate run atomically. Matching idempotency replays return the committed result without queuing again. next_run_at is the next recurring occurrence in UTC, independent of start_now.')
op('delete', '/projects/{project}/orbs/{orb}/backup-policy', 'disableBackups', 'Turn off backups', ['Backups'], role='member', require_if_match=True,
   db=['workload', 'backup_binding', 'backup_destination', 'backup_schedule', 'backup_policy_version'], ui=['S8'],
   desc='Send the current getBackupPolicy ETag. Check it and disable recurring backups atomically. Existing backups stay until deleted.')
op('post', '/projects/{project}/orbs/{orb}/backups', 'runBackupNow', 'Back up an Orb now', ['Backups'], role='member', lro=True,
   db=['backup_binding', 'backup_destination', 'backup', 'backup_file', 'backup_manifest', 'volume', 'job'], ui=['S9'], strata=['OrderService.RunTask'],
   desc=backup_coverage + ' Record the verified manifest identity before reporting success.')
op('get', '/projects/{project}/backups', 'listBackups', 'List backups (restore points)', ['Backups'], list_of='Backup',
   params=[{'name': 'workload', 'in': 'query', 'schema': UUID}, pref('Since'), pref('Until'), {'name': 'state', 'in': 'query', 'schema': enum(['queued', 'running', 'succeeded', 'failed'])}],
   db=['backup_binding', 'backup_destination', 'backup', 'backup_file', 'backup_manifest'], ui=['S10', 'C30'])
op('get', '/projects/{project}/backups/{backup}', 'getBackup', 'Get a backup', ['Backups'], ok=ref('Backup'),
   db=['backup_binding', 'backup_destination', 'backup', 'backup_file', 'backup_manifest'], ui=['S10', 'S21'],
   desc='Report verified source disk identities and sizes from the manifest even after the original Orb and volumes are deleted.')
op('delete', '/projects/{project}/backups/{backup}', 'deleteBackup', 'Delete a backup', ['Backups'], role='member', lro=True,
   db=['backup', 'backup_binding', 'backup_destination', 'backup_file', 'backup_manifest'], strata=['OrderService.RunTask'], ui=['S10'])
op('post', '/projects/{project}/backups/{backup}/restore', 'restoreBackup', 'Restore a backup', ['Backups'], role='member', lro=True, body=json_body(ref('RestoreRequest')),
   db=['backup_binding', 'backup_destination', 'backup', 'backup_file', 'backup_manifest', 'workload', 'volume', 'job'], ui=['S10'],
   strata=['OrderService.Apply', 'OrderService.RunTask'],
   extra_responses={'412': prob('PRECONDITION_FAILED: target_orb_etag did not match the replacement Orb.')},
   desc='Require a succeeded run and verify the manifest against its pinned identity and destination revision. Reject missing or mismatched manifests and incomplete or duplicate disk mappings. For replace, check the target Orb ETag, validate the mapping and reserve the target against competing edits in the admission transaction. Persist the manifest identity and source-to-target mapping with the job. Verify every file size and digest before overwriting any target disk. The backup stays immutable.')

# ================================================================ NETWORK
tag('VPCs', 'VPCs, subnets, peering and sharing (H-13 to H-17, H-24).')
op('get', '/projects/{project}/vpcs', 'listVpcs', 'List VPCs (owned and shared in)', ['VPCs'], list_of='Vpc', params=[pref('Q')], db=['vpc', 'vpc_share', 'reserved_range'], ui=['N1', 'C6'])
op('post', '/projects/{project}/vpcs', 'createVpc', 'Create a VPC', ['VPCs'], role='member', body=json_body(ref('VpcCreate')), ok=ref('Vpc'), ok_code='201', create=True,
   db=['vpc', 'subnet', 'security_group', 'reserved_range'], ui=['N2'], desc='422 RANGE_RESERVED when it touches a reserved range (H-13). A record only until a workload joins (H-24).')
op('get', '/projects/{project}/vpc-range-suggestion', 'suggestVpcRange', 'Suggest a free VPC range', ['VPCs'], ok=ref('RangeSuggestion'),
   params=[{'name': 'prefix_length', 'in': 'query', 'schema': i(minimum=8, maximum=28, default=16)}, {'name': 'skip', 'in': 'query', 'description': 'Ranges to skip ("Suggest another").', 'schema': arr(CIDR), 'explode': True}],
   db=['vpc', 'vpc_share', 'reserved_range', 'ip_pool'], ui=['N2'])
op('get', '/projects/{project}/vpcs/{vpc}', 'getVpc', 'Get a VPC', ['VPCs'], ok=ref('Vpc'), etag_read=True, db=['vpc'], ui=['N3'])
op('patch', '/projects/{project}/vpcs/{vpc}', 'updateVpc', 'Rename a VPC', ['VPCs'], role='member', body=json_body(ref('VpcUpdate'), merge=True), ok=ref('Vpc'), etag_write=True, db=['vpc'], ui=['N3'])
op('delete', '/projects/{project}/vpcs/{vpc}', 'deleteVpc', 'Delete an empty VPC', ['VPCs'], role='member', etag_write=True, db=['vpc'], ui=['N1'], desc='409 RESOURCE_IN_USE while any workload uses it. Owner project only.')
op('get', '/projects/{project}/vpcs/{vpc}/subnets', 'listSubnets', 'List subnets', ['VPCs'], list_of='Subnet', db=['subnet', 'nic'], ui=['N3', 'C6'])
op('post', '/projects/{project}/vpcs/{vpc}/subnets', 'createSubnet', 'Add a subnet', ['VPCs'], role='member', body=json_body(ref('SubnetCreate')), ok=ref('Subnet'), ok_code='201', create=True, db=['subnet'], ui=['N3'])
op('patch', '/projects/{project}/vpcs/{vpc}/subnets/{subnet}', 'updateSubnet', 'Rename a Subnet', ['VPCs'], role='member',
   body=json_body(ref('SubnetUpdate'), merge=True), ok=ref('Subnet'), etag_write=True, db=['subnet'], ui=['N3'])
op('delete', '/projects/{project}/vpcs/{vpc}/subnets/{subnet}', 'deleteSubnet', 'Delete an empty subnet', ['VPCs'], role='member', etag_write=True, db=['subnet'], ui=['N3'])
op('get', '/projects/{project}/vpcs/{vpc}/peerings', 'listPeerings', 'List peerings', ['VPCs'], list_of='Peering', db=['vpc_peering'], mvp=2)
op('get', '/projects/{project}/vpcs/{vpc}/peering-candidates', 'listPeeringCandidates', 'VPCs this one can peer with', ['VPCs'], list_of='PeeringCandidate', db=['vpc', 'project', 'project_member'], mvp=2)
op('post', '/projects/{project}/vpcs/{vpc}/peerings', 'createPeering', 'Peer two VPCs', ['VPCs'], role='member', body=json_body(ref('PeeringCreate')), ok=ref('Peering'), ok_code='201', create=True,
   db=['vpc_peering'], mvp=2, strata=['OrderService.Apply'],
   desc='Select the reviewed peer by its VPC UUID. The caller must be a member of both VPCs\' owner projects. 409 RANGE_OVERLAP when ranges overlap (H-14). Peering activates bidirectional routing at once.')
op('delete', '/projects/{project}/vpcs/{vpc}/peerings/{peering}', 'deletePeering', 'Remove a peering', ['VPCs'], role='member', db=['vpc_peering'], mvp=2, strata=['OrderService.Apply'])
op('get', '/projects/{project}/vpcs/{vpc}/shares', 'listVpcShares', 'List projects the VPC is shared into', ['VPCs'], list_of='VpcShare', db=['vpc_share'], ui=['N5'])
op('post', '/projects/{project}/vpcs/{vpc}/shares', 'shareVpc', 'Share a VPC into a project', ['VPCs'], role='owner', body=json_body(ref('VpcShareCreate')), ok=ref('VpcShare'), ok_code='201', create=True,
   db=['vpc_share'], ui=['N5'], desc='The caller must be owner in both projects (N5 "Projects where you\'re an owner").')
op('delete', '/projects/{project}/vpcs/{vpc}/shares/{shared_project}', 'unshareVpc', 'Stop sharing a VPC', ['VPCs'], role='owner', db=['vpc_share'], ui=['N5'], desc='409 RESOURCE_IN_USE while that project has workloads in it.')

tag('Security groups', 'Firewall groups per VPC (H-18, H-19, D-67).')
op('get', '/projects/{project}/security-groups', 'listSecurityGroups', 'List security groups', ['Security groups'], list_of='SecurityGroup',
   params=[{'name': 'vpc', 'in': 'query', 'schema': UUID}], db=['security_group', 'security_rule', 'nic_security_group'], ui=['N6', 'C6', 'C22'])
op('post', '/projects/{project}/security-groups', 'createSecurityGroup', 'Create a security group', ['Security groups'], role='member', body=json_body(ref('SecurityGroupCreate')),
   ok=ref('SecurityGroup'), ok_code='201', create=True, db=['security_group', 'security_rule'], ui=['N6'])
op('get', '/projects/{project}/security-groups/{group}', 'getSecurityGroup', 'Get a security group', ['Security groups'], ok=ref('SecurityGroup'), etag_read=True, db=['security_group', 'security_rule'], ui=['N7'])
op('patch', '/projects/{project}/security-groups/{group}', 'updateSecurityGroup', 'Rename a security group', ['Security groups'], role='member', body=json_body(ref('SecurityGroupUpdate'), merge=True), ok=ref('SecurityGroup'), etag_write=True, db=['security_group'], ui=['N7'])
op('delete', '/projects/{project}/security-groups/{group}', 'deleteSecurityGroup', 'Delete a security group', ['Security groups'], role='member', etag_write=True, db=['security_group'], ui=['N6'],
   desc='409 RESOURCE_IN_USE while a vNIC uses it; the default group can\'t be deleted.')
op('post', '/projects/{project}/security-groups/{group}/rules', 'addSecurityRule', 'Add a rule', ['Security groups'], role='member', body=json_body(ref('SecurityRuleCreate')),
   ok=ref('SecurityGroup'), ok_code='201', create=True, etag_write=True, db=['security_rule'], ui=['N8'], strata=['OrderService.Apply'], desc='409 ALREADY_EXISTS for a duplicate rule (N8).')
op('delete', '/projects/{project}/security-groups/{group}/rules/{rule}', 'removeSecurityRule', 'Remove a rule', ['Security groups'], role='member', etag_write=True, db=['security_rule'], ui=['N7'], strata=['OrderService.Apply'])
op('post', '/projects/{project}/security-groups/{group}/apply-preset', 'applyPreset', 'Copy a preset\'s rules in', ['Security groups'], role='member', body=json_body(ref('ApplyPresetRequest')),
   ok=ref('SecurityGroup'), etag_write=True, db=['security_rule', 'rule_preset_rule'], ui=['N7'], strata=['OrderService.Apply'], desc='Copied and unlinked (D-67); duplicates are skipped.')

tag('IP addresses', 'Pseudo public IPs from the admin\'s LAN pools (H-20, D-85, D-88, D-89, D-109).')
op('get', '/projects/{project}/public-ips', 'listPublicIps', 'List pseudo public IPs', ['IP addresses'], list_of='PublicIp', params=[pref('Q')], db=['public_ip'], ui=['N9'])
op('post', '/projects/{project}/public-ips', 'allocatePublicIp', 'Allocate a pseudo public IP', ['IP addresses'], role='member', body=json_body(ref('PublicIpCreate')), ok=ref('PublicIp'), ok_code='201',
   create=True, db=['public_ip', 'v_project_usage'], ui=['N9'], strata=['OrderService.Apply'], desc='422 QUOTA_EXCEEDED over the public_ip cap (D-88).')
op('get', '/projects/{project}/public-ips/{public_ip}', 'getPublicIp', 'Get a pseudo public IP', ['IP addresses'], ok=ref('PublicIp'), etag_read=True, db=['public_ip'], ui=['N9'])
op('post', '/projects/{project}/public-ips/{public_ip}/assign', 'assignPublicIp', 'Move it to a workload', ['IP addresses'], role='member', body=json_body(ref('AssignRequest')),
   ok=ref('PublicIp'), etag_write=True, db=['public_ip'], ui=['N9'], strata=['OrderService.Apply'])
op('post', '/projects/{project}/public-ips/{public_ip}/unassign', 'unassignPublicIp', 'Detach it from its workload', ['IP addresses'], role='member', ok=ref('PublicIp'), etag_write=True, db=['public_ip'], ui=['N9'], strata=['OrderService.Apply'])
op('delete', '/projects/{project}/public-ips/{public_ip}', 'releasePublicIp', 'Release it back to the pool', ['IP addresses'], role='member', etag_write=True, db=['public_ip'], ui=['N9'], strata=['OrderService.Apply'])

tag('Virtual IPs', 'Virtual IPs that move between allowed workloads (H-50).')
op('get', '/projects/{project}/virtual-ips', 'listVirtualIps', 'List virtual IPs', ['Virtual IPs'], list_of='VirtualIp', params=[{'name': 'vpc', 'in': 'query', 'schema': UUID}],
   db=['virtual_ip', 'virtual_ip_member', 'virtual_ip_status'], ui=['N10'])
op('post', '/projects/{project}/virtual-ips', 'createVirtualIp', 'Create a virtual IP', ['Virtual IPs'], role='member', body=json_body(ref('VirtualIpCreate')), ok=ref('VirtualIp'), ok_code='201', create=True,
   db=['virtual_ip', 'virtual_ip_member'], ui=['N10'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/virtual-ips/{vip}', 'getVirtualIp', 'Get a virtual IP', ['Virtual IPs'], ok=ref('VirtualIp'), etag_read=True, db=['virtual_ip', 'virtual_ip_status'], ui=['N10'])
op('patch', '/projects/{project}/virtual-ips/{vip}', 'updateVirtualIp', 'Change allowed workloads', ['Virtual IPs'], role='member', body=json_body(ref('VirtualIpUpdate'), merge=True), ok=ref('VirtualIp'),
   etag_write=True, db=['virtual_ip_member'], ui=['N10'], strata=['OrderService.Apply'])
op('delete', '/projects/{project}/virtual-ips/{vip}', 'deleteVirtualIp', 'Delete a virtual IP', ['Virtual IPs'], role='member', etag_write=True, db=['virtual_ip'], ui=['N10'], strata=['OrderService.Apply'])

tag('DNS', 'DNS records inside a VPC (H-43).')
op('get', '/projects/{project}/vpcs/{vpc}/dns-records', 'listDnsRecords', 'List records (automatic and user)', ['DNS'], list_of='DnsRecord',
   params=[{'name': 'type', 'in': 'query', 'schema': s()}, {'name': 'source', 'in': 'query', 'schema': enum(['automatic', 'user'])}, pref('Q')], db=['dns_record', 'nic', 'workload'], ui=['N11', 'C22'])
op('post', '/projects/{project}/vpcs/{vpc}/dns-records', 'createDnsRecord', 'Add a record', ['DNS'], role='member', body=json_body(ref('DnsRecordCreate')), ok=ref('DnsRecord'), ok_code='201', create=True,
   db=['dns_record'], ui=['N12', 'C22'], strata=['OrderService.Apply'], desc='Only A, AAAA, CNAME, TXT and SRV; MX and NS return 422 UNSUPPORTED_RECORD_TYPE (N12).')
op('patch', '/projects/{project}/vpcs/{vpc}/dns-records/{record}', 'updateDnsRecord', 'Change a record', ['DNS'], role='member', body=json_body(ref('DnsRecordUpdate'), merge=True), ok=ref('DnsRecord'), etag_write=True, db=['dns_record'], ui=['N11'], strata=['OrderService.Apply'])
op('delete', '/projects/{project}/vpcs/{vpc}/dns-records/{record}', 'deleteDnsRecord', 'Delete a record', ['DNS'], role='member', etag_write=True, db=['dns_record'], ui=['N11'], strata=['OrderService.Apply'])

# ================================================================ MONITORING
tag('Monitoring', 'Charts from Nephos\'s own history (H-41): 7 days full detail, 1 year hourly.')
op('get', '/metric-descriptors', 'listMetricDescriptors', 'List metrics', ['Monitoring'], role='self', list_of='MetricDescriptor',
   params=[{'name': 'resource_type', 'in': 'query', 'schema': s()}], db=['metric_series'], ui=['O2', 'C16', 'M2.15'])
op('post', '/projects/{project}/metrics/query', 'queryMetrics', 'Query a metric over a time range', ['Monitoring'], body=json_body(ref('MetricQuery')), ok=ref('MetricResult'), write=False,
   db=['metric_series', 'metric_point', 'metric_hourly'], ui=['O1', 'O3', 'O4', 'C12', 'C15', 'C17', 'C18', 'S3', 'G6'],
   desc='POST because a query has nested filters; it changes nothing. Ranges inside the full-detail window read metric_point; longer ones read metric_hourly. Points are capped at 2 000 per series; alignment_period_s grows to fit.')
op('post', '/admin/metrics/query', 'queryClusterMetrics', 'Query node and pool metrics', ['Admin: cluster'], role='admin', body=json_body(ref('MetricQuery')), ok=ref('MetricResult'), write=False,
   db=['metric_series', 'metric_point', 'metric_hourly'], ui=['A1', 'A3', 'A5', 'A6', 'M2.16'],
   desc='Filter by node_ids. Node load_1m, load_5m and load_15m are gauges in tasks. Compare with physical CPU threads. For disk_read_ops and disk_write_ops use the rate aligner for IOPS. Skip resets and gaps. Missing live data stays unknown.')
crud('/projects/{project}/dashboards', '/projects/{project}/dashboards/{dashboard}', 'Dashboard', 'Monitoring',
     schema='Dashboard', create_schema='DashboardCreate', update_schema='DashboardUpdate', role_write='member',
     db=['dashboard'], ui_list=['O1'], ui_create=['O1', 'M2.15'], ui_get=['O1'], ui_update=['O1'], ui_delete=['O1'])

tag('Alerts', 'Alert policies and incidents; the bell is the only channel in v1 (H-48).')
crud('/projects/{project}/alert-policies', '/projects/{project}/alert-policies/{policy}', 'AlertPolicy', 'Alerts', schema='AlertPolicy', create_schema='AlertPolicyCreate',
     update_schema='AlertPolicyUpdate', role_write='member', db=['alert'], ui_list=['O6'], ui_create=['O7', 'C18'], ui_get=['O6'], ui_update=['O6', 'O8'], ui_delete=['O6'], plural='AlertPolicies')
op('post', '/projects/{project}/alert-policies/preview', 'previewAlertPolicy', 'When a condition would have tripped', ['Alerts'], body=json_body(ref('AlertCondition')), ok=ref('PolicyPreview'), db=['metric_series', 'metric_point', 'metric_hourly'], write=False, ui=['O7'])
op('get', '/projects/{project}/incidents', 'listIncidents', 'List incidents', ['Alerts'], list_of='Incident',
   params=[{'name': 'status', 'in': 'query', 'schema': arr(enum(['open', 'acknowledged', 'resolved'])), 'style': 'form', 'explode': False}, pref('Since'), pref('Until')], db=['alert'], ui=['O5', 'G6'])
op('get', '/projects/{project}/incidents/{incident}', 'getIncident', 'Get an incident and its timeline', ['Alerts'],
   ok={'allOf': [ref('Incident'), obj({'timeline': arr(ref('IncidentEvent'))})]}, db=['alert', 'notification'], ui=['O8'])
op('post', '/projects/{project}/incidents/{incident}/acknowledge', 'acknowledgeIncident', 'Acknowledge an incident', ['Alerts'], role='member', ok=ref('Incident'), db=['alert'], ui=['O5', 'O8'])
op('get', '/admin/incidents', 'listClusterIncidents', 'List cluster-wide incidents', ['Admin: cluster'], role='admin', list_of='Incident', params=[pref('Since'), pref('Until')], db=['alert'], ui=['A1'])

tag('Notifications & events', 'The bell (D-21, D-73) and the Server-Sent Events stream.')
op('get', '/notifications', 'listNotifications', 'List my notifications', ['Notifications & events'], role='self', list_of='Notification',
   params=[{'name': 'unread', 'in': 'query', 'schema': b(default=False)}, {'name': 'after_id', 'in': 'query', 'schema': i()}], db=['notification', 'account'], ui=['G11'],
   desc='Notifications of my projects, plus cluster-wide ones for admins.')
op('post', '/notifications/read', 'markNotificationsRead', 'Mark notifications read', ['Notifications & events'], role='self', body=json_body(ref('ReadMark')), ui=['G11'],
   db=['account', 'notification'], desc='Advance the account cursor monotonically to the supplied visible notification ID. Older marks are no-ops. Refuse unknown or inaccessible forward IDs with 404.')
op('get', '/events', 'streamEvents', 'Live event stream (SSE)', ['Notifications & events'], role='self', write=False,
   params=[{'name': 'Last-Event-ID', 'in': 'header', 'description': 'Set by the browser on reconnect: the last notification id seen. Missed notifications are replayed first (D-73).', 'schema': s()},
           {'name': 'project', 'in': 'query', 'description': 'Also stream resource and operation events of this project. Omit for notifications and cluster status only.', 'schema': UUID}],
   extra_responses={'200': {'description': 'text/event-stream. See the PDF for every event type. A comment line ": ping" every 15 s keeps proxies open.',
                            'content': {'text/event-stream': {'schema': ref('EventEnvelope')}}}},
   db=['notification'], ui=['G11', 'T17', 'C1', 'C11', 'G17'])
PATHS['/events']['get']['responses'].pop('204', None)

OP_ACCESS = ('Resolve scope from the job. Require current viewer access for a project job and admin access for a cluster job. '
             'Return 404 outside scope. Recheck before returning a waited result.')
tag('Operations', 'Long-running operations: one per order to Strata (job, job_step).')
op('get', '/projects/{project}/operations', 'listOperations', 'List a project\'s operations', ['Operations'], list_of='Operation',
   params=[{'name': 'state', 'in': 'query', 'schema': s()}, {'name': 'target', 'in': 'query', 'schema': UUID}], db=['job', 'job_step'], ui=['G11'])
op('get', '/operations/{operation}', 'getOperation', 'Get an operation', ['Operations'], role='self', ok=ref('Operation'), db=['job', 'job_step'], ui=['C11', 'T14', 'A27', 'A28'], desc=OP_ACCESS)
op('post', '/operations/{operation}/wait', 'waitOperation', 'Wait for an operation to finish', ['Operations'], role='self', ok=ref('Operation'), write=False,
   params=[{'name': 'timeout_s', 'in': 'query', 'schema': i(minimum=1, maximum=60, default=30)}],
   db=['job', 'job_step'], desc=OP_ACCESS + ' Return the current operation on completion or timeout. Timeout does not cancel work.')
op('post', '/operations/{operation}/cancel', 'cancelOperation', 'Cancel a queued operation', ['Operations'], role='member', ok=ref('Operation'), db=['job'],
   desc='Require current project member access or admin for cluster jobs. Return 404 outside scope. Atomically cancel only a queued job with zero attempts before its first claim. Return 409 CONFLICT if already claimed or terminal.')

tag('Audit log', 'Who created, changed or deleted what, and when (H-44).')
op('get', '/projects/{project}/audit-events', 'listAuditEvents', 'List a project\'s activity', ['Audit log'], list_of='AuditEvent',
   params=[pref('Since'), pref('Until'), {'name': 'actor', 'in': 'query', 'schema': UUID}, {'name': 'action', 'in': 'query', 'schema': enum(['create', 'update', 'delete'])},
           {'name': 'resource_type', 'in': 'query', 'schema': s()}, {'name': 'resource_id', 'in': 'query', 'schema': s()}, pref('Q')],
   db=['audit_event'], ui=['O9', 'C24', 'G6'])
op('get', '/admin/audit-events', 'listClusterAuditEvents', 'List the whole audit log', ['Audit log'], role='admin', list_of='AuditEvent',
   params=[pref('Since'), pref('Until'), pref('ProjectQuery'), {'name': 'actor', 'in': 'query', 'schema': UUID}, pref('Q'), pref('NodeFilter')],
   db=['audit_event'], ui=['A22', 'A77'], desc='With node set, return only events with resource_type node and the exact resource_id, newest first. Include system events and configuration changes.')

tag('Search', 'One search box for resources, charts and services (G10).')
op('get', '/search', 'search', 'Search resources', ['Search'], role='self', ok=obj({'hits': arr(ref('SearchHit'))}, ['hits']),
   params=[{'name': 'q', 'in': 'query', 'required': True, 'schema': s(minLength=1, maxLength=128)}, pref('ProjectQuery'),
           {'name': 'limit', 'in': 'query', 'schema': i(minimum=1, maximum=50, default=20)}],
   db=['workload', 'volume', 'vpc', 'backup', 'project'], ui=['G10', 'G8'], desc='Resources in the given project first, then the caller\'s other projects. Only what the caller may see.')

tag('Cluster', 'Cluster health any signed-in user can see.')
op('get', '/cluster/status', 'getClusterStatus', 'Quorum, leader and nodes up', ['Cluster'], role='self', ok=ref('ClusterStatus'), strata=['ClusterService.GetStatus'], ui=['T17', 'G6', 'G17', 'C28'])

# ================================================================ ADMIN
tag('Admin: cluster', 'Admins only: nodes, pools, Strata\'s cluster settings and placement.')
op('get', '/admin/cluster', 'getClusterOverview', 'Cluster overview', ['Admin: cluster'], role='admin', ok=ref('ClusterOverview'), strata=['ClusterService.GetStatus'],
   db=['node', 'storage_pool', 'v_node_commitment', 'alert'], ui=['A1', 'M2.16'])
op('get', '/admin/cluster/config', 'getClusterConfig', 'Strata\'s cluster settings', ['Admin: cluster'], role='admin', ok=ref('ClusterConfig'), etag_read=True, strata=['ClusterService.GetConfig'], ui=['A9'])
op('patch', '/admin/cluster/config', 'updateClusterConfig', 'Change Strata\'s cluster settings', ['Admin: cluster'], role='admin', body=json_body(ref('ClusterConfig'), merge=True),
   ok=ref('ClusterConfig'), etag_write=True, strata=['ClusterService.UpdateConfig'], ui=['A9'],
   desc='Validated by Nephos and again by Strata: 422 UNSAFE_LEASE_TIMING unless lease_ms + drift_margin_ms < election_timeout_ms (D-104). Written as a Strata-owned Raft entry.')
op('get', '/admin/settings', 'getSettings', 'Nephos cluster settings', ['Admin: cluster'], role='admin', ok=ref('Settings'), etag_read=True, db=['cluster_settings'], ui=['A9', 'A10', 'A14', 'A21', 'A8'])
op('patch', '/admin/settings', 'updateSettings', 'Change Nephos cluster settings', ['Admin: cluster'], role='admin', body=json_body(ref('Settings'), merge=True), ok=ref('Settings'), etag_write=True,
   db=['cluster_settings'], ui=['A9', 'A10', 'A14', 'A21', 'A8', 'A17'], strata=['OrderService.Apply'], desc='Push CPU weights and pool thresholds to every node via NodeConfig. Reserve and overcommit affect new admissions only.')
op('get', '/admin/nodes', 'listNodes', 'List nodes', ['Admin: cluster'], role='admin', list_of='Node', db=['node', 'v_node_commitment'], strata=['ClusterService.GetStatus'], ui=['A3', 'A1'])
op('get', '/admin/nodes/{node}', 'getNode', 'Get a node', ['Admin: cluster'], role='admin', ok=ref('Node'), etag_read=True, db=['node', 'v_node_commitment'], ui=['A5', 'A6', 'A75', 'A76', 'A77'])
op('get', '/admin/nodes/{node}/workloads', 'listNodeWorkloads', 'List workloads on a node across projects', ['Admin: cluster'],
   role='admin', list_of='NodeWorkload', db=['node', 'workload', 'workload_status', 'project'], ui=['A75'],
   desc='Filter by home node and exclude deleted workloads. Include stopped allocations. Report unknown when unreachable. MVP 1 returns Orbs only.')
op('get', '/admin/nodes/{node}/volumes', 'listNodeVolumes', 'List volumes on a node across projects', ['Admin: cluster'],
   role='admin', list_of='NodeVolume', db=['node', 'storage_pool', 'volume', 'v_volume_attachment', 'workload', 'project'], ui=['A76'],
   desc='Only live volumes whose pool belongs to this node. Include detached volumes with a null workload.')
op('patch', '/admin/nodes/{node}', 'updateNode', 'Set node CPU overcommit or control preferences', ['Admin: cluster'], role='admin', body=json_body(ref('NodeUpdate'), merge=True),
   ok=ref('Node'), etag_write=True, db=['node', 'v_node_commitment'], strata=['ClusterService.UpdateMember'], ui=['A3', 'A9'], desc='Nephos stores CPU overrides locally. Only preference and rank changes call UpdateMember (D-57, D-58).')
op('delete', '/admin/nodes/{node}', 'removeNode', 'Remove a node', ['Admin: cluster'], role='admin', lro=True, etag_write=True, db=['node'],
   strata=['ClusterService.RemoveMember'], ui=['A7'], desc='Revokes its certificate (H-27); its workloads and disks are lost unless backed up. Refused without quorum.')
op('post', '/admin/join-tokens', 'createJoinToken', 'Make a one-time join token', ['Admin: cluster'], role='admin', body=json_body(ref('JoinTokenCreate')), ok=ref('JoinToken'), ok_code='201',
   create=True, strata=['ClusterService.CreateJoinToken'], ui=['A4', 'A80', 'A81', 'A82'], desc='By default issue a token-only command. The host discovers storage and requires confirmation. For unattended joins bind the ordered selection and repeat --disk for each pool. Reject overlap, aliases and occupied devices before initialization. The token and command are shown once (H-26). For keyed requests commit a 409 CONFLICT replay marker before issuing the RPC once. A matching retry returns that marker even if delivery was uncertain. Explicitly request a new token with a fresh key after a lost response.')
op('get', '/admin/storage-pools', 'listStoragePools', 'List thin pools', ['Admin: cluster'], role='admin', list_of='StoragePool', params=[pref('NodeFilter')], db=['storage_pool'], ui=['A8', 'A1', 'A76'])
op('patch', '/admin/storage-pools/{pool}', 'updateStoragePool', 'Set pool disk overcommit and thresholds', ['Admin: cluster'], role='admin', body=json_body(ref('StoragePoolUpdate'), merge=True),
   ok=ref('StoragePool'), etag_write=True, db=['storage_pool'], ui=['A8'], strata=['OrderService.Apply'],
   desc='Nephos applies the disk ratio to new commitments. Only threshold changes go to Strata.')

tag('Admin: people', 'Admins only: users, sign-in and projects.')
op('get', '/admin/users', 'listUsers', 'List users', ['Admin: people'], role='admin', list_of='AdminUser', params=[pref('Q'), {'name': 'kind', 'in': 'query', 'schema': enum(['local', 'sso', 'iam'])}],
   db=['account', 'local_credential', 'sso_identity', 'v_account_project_limit'], ui=['A11'])
op('post', '/admin/users', 'createUser', 'Create a local user', ['Admin: people'], role='admin', body=json_body(ref('AdminUserCreate')), ok=ref('AdminUser'), ok_code='201', create=True,
   db=['account', 'local_credential'], ui=['A11'])
op('get', '/admin/users/{user}', 'getUser', 'Get a user', ['Admin: people'], role='admin', ok=ref('AdminUser'), etag_read=True, db=method_tables, ui=['A12'])
op('patch', '/admin/users/{user}', 'updateUser', 'Edit a user', ['Admin: people'], role='admin', body=json_body(ref('AdminUserUpdate'), merge=True), ok=ref('AdminUser'), etag_write=True,
   db=method_tables, ui=['A12'], desc='Only enforce SSO with a matching enabled provider and linked identity. Preserve a password-capable administrator. Revoke sessions on policy changes. Disabling ends the user\'s sessions and revokes their API tokens (MVP 3).')
op('post', '/admin/users/{user}/password', 'resetUserPassword', 'Set a new password', ['Admin: people'], role='admin', body=json_body(ref('PasswordReset')), db=method_tables, ui=['A12'], desc='Reset existing local passwords only. Reject IAM and SSO-only. End other sessions.')
op('delete', '/admin/users/{user}', 'deleteUser', 'Delete a user', ['Admin: people'], role='admin', etag_write=True, db=['account'], ui=['A11'])
op('get', '/admin/sign-in', 'getSsoConfig', 'Get SSO settings', ['Admin: people'], role='admin', ok=ref('SsoConfig'), etag_read=True, db=['sealed_secret', 'sso_provider', 'sso_identity', 'account', 'local_credential'], ui=['A13'])
op('put', '/admin/sign-in', 'setSsoConfig', 'Set SSO settings', ['Admin: people'], role='admin', desc='Reject disabling or changing the issuer if it would strand a person without an allowed password. Preserve local administrator access.', body=json_body(ref('SsoConfig')), ok=ref('SsoConfig'), etag_write=True, db=['sealed_secret', 'sso_provider', 'sso_identity', 'account', 'local_credential'], ui=['A13'])
op('get', '/admin/projects', 'listAllProjects', 'List every project with its caps', ['Admin: people'], role='admin', list_of='AdminProject', params=[pref('Q')], db=['project', 'project_quota'], ui=['A14'])
op('get', '/admin/quota-defaults', 'getQuotaDefaults', 'Default quotas', ['Admin: people'], role='admin', ok=ref('QuotaDefaults'), etag_read=True, db=['quota_default'], ui=['A14'])
op('patch', '/admin/quota-defaults', 'setQuotaDefaults', 'Set default quotas', ['Admin: people'], role='admin', body=json_body(ref('QuotaDefaults'), merge=True), ok=ref('QuotaDefaults'), etag_write=True, db=['quota_default'], ui=['A14'])

tag('Admin: catalog', 'Admins only: sizes, images, recipes and devices.')
op('post', '/admin/sizes', 'createSize', 'Add a size or series', ['Admin: catalog'], role='admin', body=json_body(ref('SizeCreate')), ok=ref('Size'), ok_code='201', create=True, db=['size'], ui=['A15'])
op('patch', '/admin/sizes/{size}', 'updateSize', 'Edit a size', ['Admin: catalog'], role='admin', body=json_body(obj({'millivcpu': CPU, 'ram_mib': i(minimum=1)}, extra={'additionalProperties': False}), merge=True), ok=ref('Size'), etag_write=True,
   db=['size'], ui=['A15'], desc='Workloads already using it keep their numbers (A15).')
op('delete', '/admin/sizes/{size}', 'deleteSize', 'Delete a size', ['Admin: catalog'], role='admin', etag_write=True, db=['size'], ui=['A15'])
op('get', '/admin/image-catalog', 'listCatalogReleases', 'List catalog versions', ['Admin: catalog'], role='admin',
   list_of='CatalogRelease', db=['catalog_release','image'], ui=['A16', 'A23', 'A24', 'A25', 'A34', 'M2.17'], desc='Last verified catalog, including disabled and deprecated versions.')
op('post', '/admin/image-catalog/refresh', 'refreshImageCatalog', 'Refresh catalog metadata', ['Admin: catalog'],
   role='admin', idem=True, db=['catalog_release'], ui=['A16', 'A23', 'A28', 'A34'], desc='Also runs daily. Verify the signed feed before atomic replacement. Keep the last good catalog on failure. Never change downloaded files or enablement.')
op('post', '/admin/image-catalog/{release}/enable', 'enableImageRelease', 'Enable one image version', ['Admin: catalog'],
   role='admin', lro=True, db=['catalog_release','image','job'], ui=['A16', 'A25', 'A26', 'A28', 'A38', 'M2.17'], strata=['OrderService.RunTask'],
   body={'required': False, 'content': {'application/json': {'schema': obj({'node_id': UUID}, desc='Optional storage node override. Omit for NAS or automatic placement.')}}},
   desc='Reuse a verified local image or download and verify before enabling. Coalesce concurrent requests per version. A retired release cannot be downloaded. A failed check leaves the version disabled.')
op('get', '/admin/image-destinations', 'listImageDestinations', 'List image storage choices', ['Admin: catalog'],
   role='admin', list_of='ImageDestination', db=['node'], ui=['A25','A26','A29','A30','A38'],
   strata=['ClusterService.GetStatus'], desc='NAS and node image libraries, including offline nodes. Recheck capacity on enable.')
op('get', '/admin/images', 'listAdminImages', 'List installed images and imports', ['Admin: catalog'], role='admin',
   list_of='AdminImage', db=['image','volume','workload','job'], ui=['A16', 'A23', 'A24', 'A27', 'A28', 'A31', 'A32', 'A33', 'A34', 'A37', 'M2.17'], desc='Includes disabled versions, custom images and failed imports.')
op('post', '/admin/images', 'createImage', 'Add an image', ['Admin: catalog'], role='admin', body=json_body(ref('ImageCreate')), lro=True, ok=ref('CreateResult'), db=['image', 'job'], ui=['A29', 'A30', 'A36'],
   strata=['OrderService.RunTask'], desc='With source_url, the Operation downloads it to the NAS or node.')
op('put', '/admin/images/{image}/file', 'uploadImageFile', 'Upload the image file', ['Admin: catalog'], role='admin', lro=True,
   body={'required': True, 'content': {'application/octet-stream': {'schema': s(format='binary')}}}, db=['image'], ui=['A29'],
   desc='Streamed; supports Content-Range for resumable chunks. The Operation copies it into place ("Copying 62%").')
op('patch', '/admin/images/{image}', 'updateImage', 'Edit an image', ['Admin: catalog'], role='admin', body=json_body(ref('ImageUpdate'), merge=True), ok=ref('Image'), etag_write=True, db=['image'], ui=['A16', 'A31', 'A37', 'M2.17'])
op('delete', '/admin/images/{image}', 'deleteImage', 'Delete an image', ['Admin: catalog'], role='admin', etag_write=True, db=['image'], ui=['A32', 'A33'], desc='409 RESOURCE_IN_USE while a linked clone uses it.')
op('post', '/admin/recipes', 'createRecipe', 'Add a recipe', ['Admin: catalog'], role='admin', body=json_body(ref('RecipeCreate')), ok=ref('Recipe'), ok_code='201', create=True, db=['recipe'], ui=['A17'])
op('get', '/admin/recipes/{recipe}/file', 'getRecipeFile', 'Read a recipe file', ['Admin: catalog'], role='admin', ok=ref('RecipeFile'), etag_read=True, db=['recipe'], ui=['A17'])
op('put', '/admin/recipes/{recipe}/file', 'setRecipeFile', 'Replace a recipe file', ['Admin: catalog'], role='admin', body=json_body(ref('RecipeFile')), ok=ref('Recipe'), etag_write=True, db=['recipe'], ui=['A17'],
   desc='422 with violations when the file doesn\'t parse. Workloads keep the version they were created with (D-91).')
op('delete', '/admin/recipes/{recipe}', 'deleteRecipe', 'Delete a recipe', ['Admin: catalog'], role='admin', etag_write=True, db=['recipe'], ui=['A17'])
op('get', '/admin/devices', 'listDevices', 'List PCI devices on every node', ['Admin: catalog'], role='admin', list_of='Device', params=[pref('NodeFilter')], db=['device', 'v_device_state'], ui=['A18'])
op('patch', '/admin/devices/{device}', 'updateDevice', 'Mark or assign a device', ['Admin: catalog'], role='admin', body=json_body(ref('DeviceUpdate'), merge=True), ok=ref('Device'), etag_write=True,
   db=['device'], ui=['A18'], desc='409 RESOURCE_IN_USE when unassigning a device that is attached.')

tag('Admin: network', 'Admins only: reserved ranges and IP pools.')
crud('/admin/reserved-ranges', '/admin/reserved-ranges/{range}', 'ReservedRange', 'Admin: network', schema='ReservedRange', create_schema='ReservedRangeCreate',
     role_read='admin', role_write='admin', db=['reserved_range'], ui_list=['A19'], ui_create=['A19'], ui_get=['A19'], ui_delete=['A19'], no_update=True)
op('get', '/admin/nodes/{node}/interfaces', 'listNodeInterfaces', 'List interfaces reported by Strata', ['Admin: cluster'], role='admin',
   list_of='HostInterface', ui=['A20'], strata=['ClusterService.GetStatus'], extra_errors=['503'],
   desc='Fetch fresh inventory from the selected node through the Strata leader. Return 503 when the node is unreachable.')
crud('/admin/ip-pools', '/admin/ip-pools/{ip_pool}', 'IpPool', 'Admin: network', schema='AdminIpPool', create_schema='IpPoolCreate', update_schema='IpPoolUpdate',
     role_read='admin', role_write='admin', db=['ip_pool', 'ip_pool_node'], ui_list=['A19'], ui_create=['A20'], ui_get=['A19'], ui_update=['A19'], ui_delete=['A19'],
     desc_delete='409 RESOURCE_IN_USE while any address is allocated (A19).', plural='AdminIpPools')
for pool_write in (PATHS['/admin/ip-pools']['post'], PATHS['/admin/ip-pools/{ip_pool}']['patch']):
    pool_write['x-strata'] = ['ClusterService.GetStatus']
    pool_write['description'] = 'Recheck every serving interface against fresh Strata inventory before committing the pool.'
# rename the duplicated list op id for clarity
PATHS['/admin/ip-pools']['get']['operationId'] = 'listAdminIpPools'

op('get', '/projects/{project}/vpcs/{vpc}/tailscale', 'getVpcTailscale', 'Tailscale status and settings for a VPC', ['VPCs'], mvp=2, role='viewer', ok=ref('TailscaleConfig'), etag_read=True,
   db=['vpc_tailscale', 'vpc_tailscale_replica', 'vpc_tailscale_status'], ui=['M2.2', 'M2.3'], strata=['StatusService.Watch'])
op('put', '/projects/{project}/vpcs/{vpc}/tailscale', 'connectVpcTailscale', 'Connect or change Tailscale for a VPC', ['VPCs'], mvp=2, role='member', body=json_body(ref('TailscaleConfig')), lro=True,
   etag_write=True, idem=True, db=['vpc_tailscale', 'vpc_tailscale_replica', 'sealed_secret'], ui=['M2.3'], strata=['OrderService.Apply'],
   desc='The auth key must be reusable and pre-approved (422 FAILED_PRECONDITION when Tailscale rejects it). Strata starts the subnet router on the replica nodes hosting the VPC.')
op('delete', '/projects/{project}/vpcs/{vpc}/tailscale', 'disconnectVpcTailscale', 'Disconnect Tailscale from a VPC', ['VPCs'], mvp=2, role='member', lro=True, etag_write=True,
   db=['vpc_tailscale', 'vpc_tailscale_replica', 'sealed_secret'], ui=['M2.2'], strata=['OrderService.Apply'])
op('get', '/projects/{project}/vpcs/{vpc}/tailscale/routes', 'listVpcTailscaleRoutes', 'VPC subnets as seen on the tailnet', ['VPCs'], mvp=2, role='viewer', list_of='TunnelRoute',
   params=[pref('Q')], db=['vpc_tailscale_route', 'subnet', 'vpc'], ui=['M2.2'])
op('patch', '/projects/{project}/vpcs/{vpc}/tailscale/routes/{subnet}', 'setVpcTailscaleRoute', 'Advertise a VPC subnet or stop', ['VPCs'], mvp=2, role='member',
   body=json_body(obj({'advertised': b()}, ['advertised']), merge=True), ok=ref('TunnelRoute'), db=['vpc_tailscale_route', 'subnet', 'vpc'], ui=['M2.2'], strata=['OrderService.Apply'],
   desc='Advertises the subnet\'s real CIDR directly. A new route waits for approval in the Tailscale admin console unless the tailnet\'s policy approves Nephos routes (M2.2).')

tag('Admin: tunnels', 'Admins only: Cloudflare Tunnel, one per cluster (D-44, D-112). Tailscale is per VPC under /projects/{project}/vpcs/{vpc}/tailscale', 2)
op('get', '/admin/tunnels/cloudflare', 'getCloudflareTunnel', 'Cloudflare Tunnel status and settings', ['Admin: tunnels'], mvp=2, role='admin', ok=ref('CloudflareConfig'), etag_read=True,
   db=['tunnel_addon'], ui=['M2.4'])
op('put', '/admin/tunnels/cloudflare', 'connectCloudflareTunnel', 'Connect or change Cloudflare Tunnel', ['Admin: tunnels'], mvp=2, role='admin', body=json_body(ref('CloudflareConfig')), lro=True,
   etag_write=True, idem=True, db=['tunnel_addon', 'sealed_secret'], ui=['M2.4'], strata=['OrderService.Apply'])
op('delete', '/admin/tunnels/cloudflare', 'disconnectCloudflareTunnel', 'Disconnect Cloudflare Tunnel', ['Admin: tunnels'], mvp=2, role='admin', lro=True, etag_write=True,
   db=['tunnel_addon', 'sealed_secret'], ui=['M2.4'], strata=['OrderService.Apply'])
op('get', '/admin/tunnels/cloudflare/hostnames', 'listPublishedHostnames', 'List published hostnames', ['Admin: tunnels'], mvp=2, role='admin', list_of='PublishedHostname',
   params=[pref('Q')], ui=['M2.4'])
op('post', '/admin/tunnels/cloudflare/hostnames', 'publishHostname', 'Publish a workload port as a hostname', ['Admin: tunnels'], mvp=2, role='admin',
   body=json_body(ref('PublishedHostnameCreate')), ok=ref('PublishedHostname'), ok_code='201', create=True, ui=['M2.5'], strata=['OrderService.Apply'],
   desc='409 ALREADY_EXISTS when the name is taken in the zone. Cloudflare adds the DNS record and serves HTTPS; the workload needs no pseudo public IP or open port.')
op('patch', '/admin/tunnels/cloudflare/hostnames/{hostname}', 'updatePublishedHostname', 'Change a published hostname', ['Admin: tunnels'], mvp=2, role='admin',
   body=json_body(ref('PublishedHostnameUpdate'), merge=True), ok=ref('PublishedHostname'), etag_write=True, ui=['M2.4'], strata=['OrderService.Apply'])
op('delete', '/admin/tunnels/cloudflare/hostnames/{hostname}', 'unpublishHostname', 'Unpublish a hostname', ['Admin: tunnels'], mvp=2, role='admin', etag_write=True, ui=['M2.4'],
   strata=['OrderService.Apply'])

tag('Admin: backups', 'Admins only: backup folder, bandwidth limit, database copy.')
op('get', '/projects/{project}/backup-destinations', 'listWorkloadDestinations', 'List approved destination IDs and names only',
   ['Backups'], role='member', list_of='Ref', db=['backup_destination'], ui=['S9'])
destinations = '/admin/backup-destinations'
admin_backup = dict(tags=['Admin: backups'], role='admin', ui=['A21'])
op('get', destinations, 'listBackupDestinations', 'List destinations and last connection checks',
   list_of='BackupDestination', db=['backup_destination'], **admin_backup)
op('post', destinations + '/test', 'testBackupDestination', 'Probe a candidate without saving it',
   body=json_body(ref('DestinationInput')), lro=True, strata=['OrderService.RunTask'],
   desc='Return observed identity, executor, free bytes or sanitized error in the operation result. Remove probe files.', **admin_backup)
op('post', destinations, 'createBackupDestination', 'Save a tested destination', create=True,
   body=json_body(ref('DestinationInput')), ok=ref('BackupDestination'), ok_code='201',
   db=['backup_destination'], desc='Require a matching successful probe and mount identity. Seal credentials before persistence.', **admin_backup)
op('put', destinations + '/{destination}', 'updateBackupDestination', 'Create a tested revision',
   body=json_body(ref('DestinationInput')), ok=ref('BackupDestination'), etag_write=True, idem=True,
   db=['backup_destination'], desc='Require a fresh probe. Preserve revisions referenced by policies and restore points.', **admin_backup)
op('delete', destinations + '/{destination}', 'deleteBackupDestination', 'Remove an unused destination',
   etag_write=True, db=['backup_destination', 'backup_binding', 'system_backup_policy', 'system_backup', 'job'],
   desc='Reject referenced revisions with 409. Never erase stored files.', **admin_backup)
op('get', '/admin/system-backup-policy', 'getSystemBackupPolicy', 'Read the optional encrypted backup policy',
   ok=nullable(ref('SystemBackupPolicy')), etag_read=True, db=['system_backup_policy'], **admin_backup)
op('put', '/admin/system-backup-policy', 'setSystemBackupPolicy', 'Configure encrypted system backups',
   body=json_body(ref('SystemBackupPolicy')), ok=ref('SystemBackupPolicy'), etag_write=True, idem=True,
   db=['system_backup_policy', 'backup_destination'], desc='Require a verified independent destination. Null cron retains manual runs.', **admin_backup)
op('post', '/admin/system-backups', 'runSystemBackup', 'Create an encrypted cluster recovery archive now',
   lro=True, db=['system_backup_policy', 'system_backup', 'backup_destination'], strata=['OrderService.RunTask'],
   desc='Require configured policy and eligible executor. Publish only a complete verified recovery point. Restore offline.', **admin_backup)
op('get', '/admin/backup-runs', 'listBackupRuns', 'Recent block, system and database copy runs', ['Admin: backups'], role='admin', list_of='BackupRun', params=[pref('Since')], db=['backup_binding', 'backup_destination', 'backup', 'system_backup', 'job'], ui=['A21'])
op('post', '/admin/db-copies', 'copyDatabaseNow', 'Copy the Nephos database now', ['Admin: backups'], role='admin', lro=True, db=['job'], ui=['A21'], strata=['OrderService.RunTask'])

# ================================================================ MVP 3
tag('API tokens', 'Per-user API tokens (H-42, D-106)', 3)
op('get', '/me/api-tokens', 'listMyTokens', 'List my API tokens', ['API tokens'], mvp=3, role='self', list_of='ApiToken', db=['api_token'], ui=['M3.2'])
op('post', '/me/api-tokens', 'createMyToken', 'Create an API token', ['API tokens'], mvp=3, role='self', body=json_body(ref('ApiTokenCreate')), ok=ref('ApiTokenSecret'), ok_code='201', create=True,
   db=['api_token'], ui=['M3.3', 'M3.4'], desc='The secret is in this response only (M3.4).')
op('delete', '/me/api-tokens/{token}', 'revokeMyToken', 'Revoke an API token', ['API tokens'], mvp=3, role='self', db=['api_token'], ui=['M3.2'])
tag('IAM accounts', 'Accounts that live inside one project (D-30, D-62)', 3)
op('get', '/projects/{project}/iam-accounts', 'listIamAccounts', 'List IAM accounts', ['IAM accounts'], mvp=3, list_of='IamAccount', db=['iam_account', 'account'], ui=['M3.5'])
op('post', '/projects/{project}/iam-accounts', 'createIamAccount', 'Create an IAM account', ['IAM accounts'], mvp=3, role='owner', body=json_body(ref('IamAccountCreate')), ok=ref('IamAccountCreated'),
   ok_code='201', create=True, db=['iam_account', 'account', 'project_member', 'api_token'], ui=['M3.6', 'M3.21'],
   desc='When requested, issue the named token with the explicit lifetime and scope it to this project in the account-creation transaction. Return the expiry timestamp or null and show the secret only on first success. A matching keyed retry identifies the original IAM account and omits the secret. Use the token list and requested name to find and revoke the original token after a lost reply.')
op('get', '/projects/{project}/iam-accounts/{account}', 'getIamAccount', 'Get an IAM account', ['IAM accounts'], mvp=3, ok=ref('IamAccount'), etag_read=True, db=['iam_account'], ui=['M3.7'])
op('patch', '/projects/{project}/iam-accounts/{account}', 'updateIamAccount', 'Change role, description or disable', ['IAM accounts'], mvp=3, role='owner', body=json_body(ref('IamAccountUpdate'), merge=True),
   ok=ref('IamAccount'), etag_write=True, db=['iam_account', 'project_member'], ui=['M3.7'])
op('delete', '/projects/{project}/iam-accounts/{account}', 'deleteIamAccount', 'Delete an IAM account', ['IAM accounts'], mvp=3, role='owner', etag_write=True, db=['iam_account', 'account'], ui=['M3.7'])
op('get', '/projects/{project}/iam-accounts/{account}/tokens', 'listIamTokens', 'List an IAM account\'s tokens', ['IAM accounts'], mvp=3, role='owner', list_of='ApiToken', db=['api_token'], ui=['M3.7'])
op('post', '/projects/{project}/iam-accounts/{account}/tokens', 'createIamToken', 'Create a token for an IAM account', ['IAM accounts'], mvp=3, role='owner', body=json_body(ref('ApiTokenCreate')),
   ok=ref('ApiTokenSecret'), ok_code='201', create=True, db=['api_token'], ui=['M3.7'], desc='project_id is forced to this project.')
op('delete', '/projects/{project}/iam-accounts/{account}/tokens/{token}', 'revokeIamToken', 'Revoke an IAM account token', ['IAM accounts'], mvp=3, role='owner', db=['api_token'], ui=['M3.7'])

# ---------------------------------------------------------------- the document
info = {
    'title': 'Nephos API',
    'version': '1.0.0',
    'summary': 'The dashboard-facing API of Nephos, the cloud layer of Nephos × Strata.',
    'description': (
        'Resource-oriented REST over HTTPS, served by Nephos on the cluster\'s virtual IP (D-55, D-100), with Server-Sent Events for live updates (D-22).\n\n'
        'Conventions (details and diagrams in nephos-api-design.pdf):\n'
        '- Paths are /api/v1/...; resources live under /projects/{project}; ids are UUIDv7.\n'
        '- JSON in snake_case; times are RFC 3339 UTC (D-111); sizes carry their unit in the field name (ram_mib, size_gib).\n'
        '- Errors are RFC 9457 problem details with a stable code.\n'
        '- Lists: page_size, page_token, order_by; responses carry next_page_token and total_size.\n'
        '- Use Idempotency-Key and If-Match where declared; PATCH is JSON Merge Patch (RFC 7396).\n'
        '- Writes that Strata must carry out return 202 with an Operation; writes only in Nephos\'s store return 200 or 201 once committed through Raft (D-61).\n'
        '- Without quorum every write returns 503 CLUSTER_READ_ONLY; reads keep working (H-2, D-97).\n'
        '- x-write marks a state-changing request, independent of HTTP method. WebSocket input requires separate permission.\n'
        '- x-mvp marks the MVP of each operation; x-min-role the project role it needs (D-77); x-db and x-ui trace it to the schema and the hi-fi screens.'),
    'contact': {'name': 'Suppakorn Krabtong (Tae)'},
    'license': {'name': 'GNU Affero General Public License v3.0 only', 'identifier': 'AGPL-3.0-only'},
}
# Additional screens for actions, confirmations and recovery.
ACTION_SCREENS = {
    'createBackupDestination': ['A78'],
    'updateBackupDestination': ['A78'],
    'testBackupDestination': ['A78'],
    'getSystemBackupPolicy': ['A79'],
    'setSystemBackupPolicy': ['A79'],
    'acknowledgeIncident': ['O25'],
    'allocatePublicIp': ['N26'],
    'approveDevice': ['M3.23'],
    'assignPublicIp': ['N27'],
    'attachVolume': ['S17', 'S24'],
    'cancelOperation': ['G24', 'G25'],
    'changeMemberRole': ['O29'],
    'changeMyPassword': ['G18', 'G19'],
    'connectCloudflareTunnel': ['M2.23', 'M2.27'],
    'connectVpcTailscale': ['M2.21'],
    'copyDatabaseNow': ['A70'],
    'createCube': ['M2.39', 'M2.40'],
    'createDashboard': ['O17'],
    'createIamToken': ['M3.20', 'M3.21'],
    'createJoinToken': ['A42'],
    'createPeering': ['M2.48', 'M2.50'],
    'createProject': ['G22'],
    'createRecipe': ['A60'],
    'createReservedRange': ['A64'],
    'createSecurityGroup': ['N22'],
    'createSize': ['A57'],
    'createSnapshot': ['S14', 'S27'],
    'createSpark': ['M2.30', 'M2.31'],
    'createSubnet': ['N14', 'N15'],
    'createUser': ['A50'],
    'createVolume': ['S16', 'S22'],
    'deleteAlertPolicy': ['O24'],
    'deleteBackup': ['S20', 'S32'],
    'deleteCube': ['M2.46', 'M2.47'],
    'deleteDashboard': ['O19'],
    'deleteDnsRecord': ['N34'],
    'deleteIamAccount': ['M3.19'],
    'deleteIpPool': ['A69'],
    'deleteOrb': ['C3', 'C47'],
    'deletePeering': ['M2.49'],
    'deleteProject': ['O30'],
    'deleteRecipe': ['A61'],
    'deleteReservedRange': ['A66'],
    'deleteSecurityGroup': ['N25'],
    'deleteSize': ['A59'],
    'deleteSnapshot': ['S15', 'S28'],
    'deleteSpark': ['M2.35', 'M2.36'],
    'deleteSshKey': ['G21'],
    'deleteSubnet': ['N16'],
    'deleteUser': ['A53'],
    'deleteVirtualIp': ['N31'],
    'deleteVolume': ['S12', 'S23'],
    'deleteVpc': ['N18', 'N19'],
    'denyDevice': ['M3.24'],
    'detachVolume': ['S13', 'S25'],
    'disableBackups': ['S18'],
    'disconnectCloudflareTunnel': ['M2.26', 'M2.28'],
    'disconnectVpcTailscale': ['M2.20', 'M2.22'],
    'getClusterStatus': ['T18'],
    'getDashboard': ['O18'],
    'getDeviceApproval': ['M3.25'],
    'getNode': ['A41'],
    'getOperation': ['G25', 'G26', 'C39', 'C40', 'C41', 'C43', 'C44', 'C45', 'C46', 'C47', 'C48', 'S22', 'S23', 'S24', 'S25', 'S26', 'S27', 'S28', 'S29', 'S30', 'S31', 'S32', 'S33', 'S34', 'A43', 'A70', 'M2.21', 'M2.22', 'M2.27', 'M2.28', 'M2.30', 'M2.32', 'M2.34', 'M2.36', 'M2.39', 'M2.40', 'M2.43', 'M2.44', 'M2.45', 'M2.47'],
    'getOrbSshConfig': ['C37'],
    'getReservedRange': ['A65'],
    'getSshKey': ['G20'],
    'growVolume': ['S26'],
    'listAuditEvents': ['O26'],
    'listBackupRuns': ['A71'],
    'listClusterAuditEvents': ['A72'],
    'listDashboards': ['O17'],
    'listDnsRecords': ['N35'],
    'listImages': ['C49'],
    'listMyTokens': ['M3.13', 'M3.15'],
    'listNodeInterfaces': ['A73', 'A74'],
    'listOperations': ['G23', 'G28'],
    'listPeeringCandidates': ['M2.48'],
    'listPeerings': ['M2.48'],
    'listProjectDevices': ['C50'],
    'listVpcTailscaleRoutes': ['M2.19'],
    'moveOrb': ['C39', 'C40'],
    'previewAlertPolicy': ['O23'],
    'releasePublicIp': ['N29'],
    'removeMember': ['O28'],
    'removeNode': ['A43', 'A44'],
    'removeSecurityRule': ['N24'],
    'resetUserPassword': ['A51'],
    'resizeOrb': ['C41', 'C42'],
    'restartCube': ['M2.42', 'M2.43'],
    'restartOrb': ['C3', 'C34', 'C46'],
    'restoreBackup': ['S21', 'S33', 'S34'],
    'retryOrb': ['C38', 'C48'],
    'revokeIamToken': ['M3.22'],
    'revokeMyToken': ['M3.14'],
    'rollbackSnapshot': ['S29'],
    'runBackupNow': ['S19', 'S30', 'S31'],
    'setQuotaDefaults': ['A55'],
    'setSsoConfig': ['A54'],
    'setVpcTailscaleRoute': ['M2.18'],
    'startCube': ['M2.44'],
    'startOrb': ['C45'],
    'startSpark': ['M2.32'],
    'stopCube': ['M2.45'],
    'stopOrb': ['C3', 'C44'],
    'stopSpark': ['M2.33', 'M2.34'],
    'streamSparkOutput': ['M2.37'],
    'takeOrbSnapshot': ['C3', 'C43'],
    'unassignPublicIp': ['N28'],
    'unpublishHostname': ['M2.25'],
    'unshareVpc': ['N20'],
    'updateAlertPolicy': ['O22'],
    'updateClusterConfig': ['A48'],
    'updateCube': ['M2.41'],
    'updateDashboard': ['O18'],
    'updateDevice': ['A62', 'A63'],
    'updateDnsRecord': ['N33'],
    'updateIamAccount': ['M3.17', 'M3.18'],
    'updateIpPool': ['A68', 'A74'],
    'updateNode': ['A40'],
    'updateOrb': ['C35'],
    'updateOrbInterface': ['C36'],
    'updatePublishedHostname': ['M2.24'],
    'updateSecurityGroup': ['N23'],
    'updateSize': ['A58'],
    'updateStoragePool': ['A46', 'A47'],
    'updateUser': ['A52'],
    'updateVirtualIp': ['N30'],
    'updateVolume': ['S11'],
    'updateVpc': ['N17'],
    'waitOperation': ['G26', 'M3.26'],
}
for methods in PATHS.values():
    for operation in methods.values():
        extra = ACTION_SCREENS.pop(operation['operationId'], [])
        if extra:
            operation['x-ui'] = list(dict.fromkeys(operation.get('x-ui', []) + extra))
assert not ACTION_SCREENS, ACTION_SCREENS

doc = {
    'openapi': '3.1.0',
    'info': info,
    'jsonSchemaDialect': 'https://spec.openapis.org/oas/3.1/dialect/base',
    'servers': [{'url': 'https://{cluster}/api/v1', 'description': 'The cluster\'s virtual IP or its DNS name.',
                 'variables': {'cluster': {'default': 'nephos.homelab.lan'}}}],
    'security': [{'session': []}, {'token': []}],
    'tags': TAGS,
    'paths': dict(PATHS),
    'components': C,
}
# The SSE events are documented as webhooks-like named examples in components for codegen.
C['schemas']['SseHello'] = obj({'leader': ref('Ref'), 'term': i(), 'nephos_version': s(), 'replayed': i('Notifications replayed after Last-Event-ID.')},
                               desc='data of the hello event.')
C['schemas']['SseSessionExpiring'] = obj({'expires_at': TS}, ['expires_at'], 'data of session.expiring.')
C['schemas']['SseResync'] = obj({'reason': enum(['leader_changed', 'buffer_overflow', 'too_old'])}, ['reason'], 'data of resync.')

class Dumper(yaml.SafeDumper):
    pass
def _str(dumper, data):
    if '\n' in data:
        return dumper.represent_scalar('tag:yaml.org,2002:str', data, style='|')
    return dumper.represent_scalar('tag:yaml.org,2002:str', data)
Dumper.add_representer(str, _str)
Dumper.ignore_aliases = lambda self, data: True

with open(OUT, 'w') as f:
    f.write('# Nephos API: OpenAPI 3.1. Generated by src/gen_openapi.py; edit the generator, not this file.\n')
    yaml.dump(doc, f, Dumper=Dumper, sort_keys=False, allow_unicode=True, width=200)
nops = sum(len(v) for v in PATHS.values())
print(f'wrote {OUT}: {len(PATHS)} paths, {nops} operations, {len(SC)} schemas')
