"""Extract operation IDs used to track MVP 1 coverage."""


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
