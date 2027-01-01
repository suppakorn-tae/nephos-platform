"""Generate component handoffs from the screen inventory and OpenAPI operation metadata."""
import re
from collections import defaultdict

from catalog import HERE, cards as groups, ops, releases, screens


def screen_contexts():
    """Reuse the review case and flow owner. The contract owns the operation list."""
    rows = {}
    for line in (HERE.parents[1] / 'docs/design/ux/inventory.md').read_text().splitlines():
        if ' | ' not in line:
            continue
        label, case, flow, *_ = line.split(' | ')
        code = label.lstrip('[').split(']')[0].split()[0]
        if code in screens:
            owner = re.sub(r'\[([^]]+)\]\([^)]+\)', r'\1', flow)
            rows[code] = case, 'Flow ' + owner if owner[0].isdigit() else owner
    return rows


contexts = screen_contexts()

# Sources supplied by the parent, even when x-ui only lists a mutation.
# Referencing an owner does not schedule another read on opening its drawer.
parent_sources = {
    'getSession': 'G3 G7 G12 G16 G18 G19 T1 T2 T3 T4 T5 T6',
    'getAuthConfig': 'G2',
    'getMe': 'G4 G18 G19 G22',
    'listSshKeys': 'G21 G27',
    'listOperations': 'G24',
    'listOrbs': 'C2 C3',
    'getOrb': 'C14 C22 C25 C29 C34 C35 C36 C38 C42 C51 C52 C53 S21',
    'getVolume': 'S4 S5 S11 S12 S13 S14 S17 S35 S36',
    'getSnapshot': 'S7 S15 S16',
    'getBackupPolicy': 'S18 S19',
    'getBackup': 'S20 S21 S37',
    'listSubnets': 'N15',
    'getVpc': 'N13 N14 N15 N16 N17 N18 N19 N20',
    'getSecurityGroup': 'N8 N21 N23 N24 N25',
    'listSecurityGroups': 'N22 C36',
    'listPublicIps': 'N26 N27 N28 N29',
    'listVirtualIps': 'N30 N31',
    'listDnsRecords': 'N12 N32 N33 N34',
    'listMembers': 'O12 O27 O28 O29',
    'getQuotas': 'O14',
    'getProject': 'O16 O30',
    'getDashboard': 'O19',
    'listAlertPolicies': 'O20 O21 O22 O24',
    'getIncident': 'O25',
    'getClusterOverview': 'A2',
    'getNode': 'A7 A39 A40 A44',
    'listAdminImages': 'A35 A36',
    'listStoragePools': 'A45 A46 A47',
    'getClusterConfig': 'A48',
    'listUsers': 'A49 A50 A51 A52 A53',
    'getSsoConfig': 'A54',
    'getQuotaDefaults': 'A55',
    'listSizes': 'A15 A56 A57 A58 A59',
    'listRecipes': 'A17 A60 A61',
    'getSettings': 'A17',
    'listDevices': 'A62 A63',
    'listReservedRanges': 'A64 A66',
    'listAdminIpPools': 'A67 A68 A69',
}

# These details cannot be inferred from x-ui. A screen can consume an earlier
# response or present an action belonging to a different step of the same flow.
guidance = {
    'G14': 'Use Account.sign_in and provider availability. Link or unlink inline with password proof. Start first-password verification with authorizeMyPassword. Never replay finishOidc. Follow docs/design/flows/transitions.md#sign-in-methods.',
    'G18': 'For initial setup require fresh SSO proof and first_password=true. For a change require current_password. Confirm the new password locally.',
    'G19': 'Keep both setup and change modes. Focus the mismatched confirmation and send nothing. Clear secrets on expiry.',
    'A11': 'Render method badges and policy from sign_in. Filter by creation origin separately. Keep Edit and Disable or Enable aligned.',
    'A12': 'Allow Require SSO only for a usable link. Preserve local admin access. Explain session revocation before saving.',
    'A13': 'Warn before changing issuer or disabling SSO. Keep current settings if users would lose access.',
    'A49': 'Show Delete user only for an eligible disabled account. Keep Reset password in its table column when permitted.',
    'A50': 'Create a password login. Explain how to link SSO in Profile.',
    'A51': 'Only reset an existing password if policy permits. Preserve SSO.',
    'A52': 'Explain that disabling blocks both methods and ends sessions.',
    'A53': 'Deletion removes the Nephos account and its bindings. The provider account survives.',
    'A54': 'Distinguish invalid settings from lockout risk. Preserve the draft and offer a path to review users.',
    'G1': 'Start OIDC only on sign-in. The callback handles finishOidc. Never replay it on reload.',
    'G3': 'Reuse useProjects for Session.account.id and ProjectList.items. Get admin access from Session.is_admin. '
          'Project.my_role is project-only. The full view uses Me.project_limit and Me.can_create_projects.',
    'G24': 'Use the queued operation selected in G23. Keep job closes without sending. A 409 opens G25.',
    'G25': 'Refresh the current operation by ID after cancellation loses a race. Do not cancel again.',
    'C3': 'Use C1 selected Orb IDs, current states, permissions and ETags. Allow only eligible targets after review. '
          'Follow docs/design/flows/transitions.md#orb-bulk-actions. Review C29 per deletion. Report partial results. No batch endpoint.',
    'C5': 'Keep one OrbCreate draft through C5–C9. Omit an untouched or cleared name. '
          'A validation result is not acceptance. Only a 202 starts tracking.',
    'C6': 'Bind network selections to the current VPC and subnet IDs. Require saved, generated or pasted SSH keys, an SSH password, or both. Keep passwords out of persisted drafts. Keys enable passwordless sudo for the entire account.',
    'C7': 'Keep advanced fields in the C5 draft and recheck placement after edits.',
    'C8': 'Keep the selected device ID in the C5 draft. Recheck availability before submission.',
    'C9': 'Use Problem.violations from the refused request and the C5 draft. No job exists yet.',
    'C10': 'Read CreateResult.generated_private_key only from the initial response. '
           'Clear on exit. Continue to C11 by CreateResult.operation.id even if the key is unavailable.',
    'C11': 'Use CreateResult.operation.id and the assigned resource ID. '
           'Open the console only on request. Reconcile to C12 or C31.',
    'C29': 'Use Orb.name, etag and volumes[]. Start blank and unchecked. Require an exact name match. '
           'Only a verified delete_with_workload=true permits removal. Retain unchecked or unknown-policy IDs '
           'in DeleteOrbRequest.keep_volume_ids. Reconfirm on 412. A 202 opens C47.',
    'C47': 'Track the operation ID returned to C29. Reconcile Orbs, detached volumes and addresses on completion.',
    'S10': 'Use the selected Backup.id, workload and files. Default RestoreRequest.mode to new_orb. '
           'Replace opens S21 for review. Delete belongs to S20. A 202 opens S33.',
    'S21': 'Match Backup.files to current Orb.volumes. Show each mapping before confirmation. List each disk name, kind and size. Explain stop and overwrite. Block unresolved mappings. '
           'Allow replace only after explicit confirmation and verified eligibility. Cancel returns to S10. A 202 opens S33.',
    'S33': 'Track the operation returned to S10 or S21. Keep RestoreRequest.mode. Only new_orb leaves the source untouched. For replace, name the overwritten disks. Refresh the Orb and disks on success. Failure opens S34.',
    'S34': 'Retain the restore point and mode. Reconcile the failed job and target before returning to review for a deliberate retry.',
    'C19': 'Pass the C12 Orb ID only after the user opens Console.',
    'C20': 'Use Orb.console_autologin. Managed images sign in automatically. Custom images control login. Offer SSH without retrying automatically.',
    'A9': 'Read vip_address and nephos_vip from getClusterConfig. Never include them in a patch.',
    'A6': 'Use getNode and queryClusterMetrics on the existing Overview. Keep workload rows in Workloads.',
    'A4': 'Read JoinToken.command, cluster_name, vip_address, ca_sha256 and expires_at from the initial response. Clear on exit or expiry.',
    'A42': 'Discard the expired token and command. Require a new explicit generation request.',
    'A78': 'Use the A21 candidate draft and selected destination. A successful test job for the current candidate and mount identity is required before save.',
    'A80': 'Default to discovery on the joining host. Import inventory only for automation. Create the join token only after explicit Generate.',
    'A81': 'Use A80 inventory and checked device IDs. Done returns the selection without creating a token.',
    'A82': 'Use A80 inventory and A81 selections. Only explicit Generate may return the A4 command.',
    'T10': 'Use the failed read and safe Problem.request_id from the caller. Retry only that read.',
    'T11': 'Use the caller’s access denial. Clear private rows and offer a permitted destination.',
    'T12': 'Use the caller’s missing-resource state. Return to the owning list without exposing hidden data.',
    'T15': 'Use the calling form’s dirty state. Only explicit discard clears the draft.',
    'A46': 'Compare promised space with the proposed logical limit independently of physical usage.',
    'A47': 'Compare draft thresholds on one percentage scale. Preserve the last saved values.',
    'A48': 'Place lease and drift on one scale against the election timeout. Equality is invalid.',
    'A69': 'Trace the allocation from its pool to the Orb preventing deletion.',
    'A71': 'Show the full destination using measured capacity and remaining space. A failed run alone cannot establish a usage percentage.',
    'C21': 'Compare remaining GiB beside percentage used. Subtract Volume.used_bytes from size_gib converted to bytes before rounding. Hide the comparison for missing or stale readings.',
    'C22': 'Trace the selected Orb through its vNIC to the subnet and VPC. Lines show attachment only.',
    'N15': 'Align both CIDRs on the same address axis. Count all addresses, including reserved ones. Check the full authorized listSubnets result and keep server validation.',
    'N16': 'Show the subnet and its workload dependency without inventing names.',
    'N18': 'Distinguish subnet membership from sharing with another project.',
    'N20': 'Trace the shared network to workloads in the consuming project.',
    'N25': 'Show each attached Orb before the group can be removed.',
    'N27': 'Compare the current and proposed Orb before transferring the address.',
    'N28': 'Show that the project keeps the address after unassignment.',
    'N29': 'Show return to the shared pool and loss of the allocation.',
    'N30': 'Distinguish the current holder from eligible Orbs. Never infer failover order.',
    'O23': 'Compare uninterrupted time above threshold to the required duration. Only use continuous evaluated samples. Hide elapsed time across gaps or when evaluation rules are unknown. Never infer notification delivery.',
    'O30': 'Compare blocking resource counts on one scale. Do not turn them into a completion percentage. Hide unavailable counts instead of treating them as zero.',
    'S13': 'Show the disk remaining on its node after detachment.',
    'S15': 'Distinguish the lost snapshot from the retained disk.',
    'S16': 'Show the snapshot and its detached copy as distinct resources.',
    'S17': 'Compare node identities before attaching. A failed match blocks attachment.',
    'S5': 'Split the proposed disk size into current capacity and irreversible growth.',
    'T16': 'Use shortcut bindings from the active shell and feature.',
}

# A write shown beside an outcome identifies the source, never a mount effect.
outcomes = {'Operation', 'Secret'}
# Some read-only HTTP operations still require explicit interaction.
interactive = {'startOidc', 'openOrbConsole'}
input_hints = {
    'Collection': 'Use the owner’s scoped rows, filters, cursor and selection.',
    'Confirm': 'Use the selected target, current permissions and impact. Cancel returns focus without submitting.',
    'Detail': 'Use the current resource identity and selected tab.',
    'Edit': 'Use the owner’s current values and draft. Keep safe input on rejection.',
    'Monitor': 'Use the selected scope and time range. Handle stale or failed panels independently.',
    'Navigate': 'Use the active shell or parent selection and permitted commands. Return focus on dismissal.',
    'Operation': 'Use the owner’s pending or observed state. Never redispatch on reload.',
    'Recover': 'Use the owner’s observed result. Never resubmit automatically.',
    'Secret': 'Use transient response data only. Never log, persist or regenerate it on mount.',
}


def handoff(code, milestone, api_owner, schemas, resolve):
    case, owner = contexts[code]
    lines = [f'**Inputs** {owner} · {input_hints[case]}']
    if code in guidance:
        lines.append(guidance[code])
    if case in ('Operation', 'Recover') and code in ops['getOperation'][2]['x-ui']:
        lines.append('Show Operation.id and View operation. Follow observed steps. On failure include error.request_id when available.')
    sections = defaultdict(list)
    write_statuses = set()
    for name, (_, _, op) in ops.items():
        inherited = code in parent_sources.get(name, '').split()
        if not inherited and code not in op['x-ui']:
            continue
        kinds = {'101': 'WebSocket', '302': 'redirect'}
        responses = [f'{status} {kinds.get(status, schemas(response))}' for status, response in op['responses'].items()
                     if status.startswith(('1', '2')) or status == '302']
        fields = [schemas(op['requestBody'])] if 'requestBody' in op else []
        fields += [resolve(p)['name'] for p in op.get('parameters', []) if resolve(p)['in'] == 'header'
                   and resolve(p)['name'] in ('If-Match', 'Idempotency-Key')]
        source = f"`{name}` ({op['x-min-role']})"
        if fields:
            source += ' ' + ', '.join(fields)
        source += ' → ' + ' or '.join(responses)
        release = groups[api_owner[name]]['m']
        if release > milestone:
            source += f' (deferred to {releases[release-1][0]})'
        if inherited:
            section = 'Parent data'
        elif name in interactive:
            section = 'On request'
        elif not op['x-write']:
            section = 'Read sources'
        elif case == 'Recover':
            section = 'Related actions'
        elif case in outcomes:
            section = 'Prior actions'
        else:
            section = 'Action contracts'
            write_statuses.update(op['responses'])
        sections[section].append(source)

    for section in ('Parent data', 'Read sources', 'On request', 'Prior actions', 'Related actions', 'Action contracts'):
        if sections.get(section):
            lines.append(f"- **{section}** " + ' · '.join(sections[section]))
    if not sections:
        lines.append('- Use parent state and local callbacks. No direct operation is mapped.')
    if 'Action contracts' in sections:
        steps = []
        if '202' in write_statuses:
            steps.append('Track 202 by operation ID via `getOperation` until terminal.')
        if '412' in write_statuses:
            steps.append('On 412 refresh and review changes before retrying.')
        if steps:
            lines.append('- ' + ' '.join(steps))
    return '\n'.join(lines)
