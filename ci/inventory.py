"""Extract operation and screen IDs used to track MVP 1 coverage."""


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
