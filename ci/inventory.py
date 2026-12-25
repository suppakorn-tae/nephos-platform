"""Extract MVP 1 coverage IDs and validate evidence against them."""


def mvp1_operations(doc):
    """Return MVP 1 operations keyed by their unique OpenAPI operation ID."""
    seen = set()
    inventory = {}
    for path in doc['paths'].values():
        for operation in path.values():
            name = operation['operationId']
            if name in seen:
                raise ValueError(f'Duplicate operation ID: {name}')
            seen.add(name)
            if operation['x-mvp'] == 1:
                inventory[name] = operation
    return inventory


def mvp1_screens(rows):
    """Return MVP 1 TSV rows keyed by code; reject duplicate MVP 1 codes.

    Rows are mappings such as those produced by csv.DictReader, with string
    values for the TSV columns. Non-MVP 1 rows are excluded.
    """
    inventory = {}
    for row in rows:
        if row['mvp'] == '1':
            code = row['code']
            if code in inventory:
                raise ValueError(f'Duplicate screen code: {code}')
            inventory[code] = row
    return inventory


def validate_evidence(rows, known_ids, expected_commit):
    """Reject invalid evidence rows and return IDs with no evidence."""
    known = set(known_ids)
    covered = set()
    cases = set()
    for row in rows:
        identifier = row['id']
        if identifier not in known:
            raise ValueError(f'Unknown ID: {identifier}')
        case = (identifier, row['test'])
        if case in cases:
            raise ValueError(f'Duplicate case: {identifier} / {case[1]}')
        if row['commit'] != expected_commit:
            raise ValueError(f"Wrong commit: {row['commit']} (expected {expected_commit})")
        cases.add(case)
        covered.add(identifier)
    return known - covered


def missing_evidence(rows, known_ids, expected_commit, freeze):
    """Report missing IDs, failing on missing evidence during feature freeze."""
    missing = sorted(validate_evidence(rows, known_ids, expected_commit))
    if freeze and missing:
        raise ValueError(f"Missing evidence: {', '.join(missing)}")
    return missing
