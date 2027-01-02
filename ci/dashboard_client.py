"""Generate the dashboard's operation bindings from the Nephos contract."""
import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "web/data/contract.ts"


def generate(doc):
    components = doc["components"]
    types = {}

    def render(schema, required_alternative=False):
        if schema is False:
            return "never"
        if "$ref" in schema:
            name = schema["$ref"].split("/")[-1]
            if name not in types:
                types[name] = render(components["schemas"][name])
            return name
        if "const" in schema:
            return json.dumps(schema["const"])
        if "enum" in schema:
            return " | ".join(map(json.dumps, schema["enum"]))
        # Merge object alternatives with the fields shared by every branch.
        for keyword in ("oneOf", "anyOf"):
            choices = schema.get(keyword, [])
            if schema.get("type") != "object" or not choices or not all(
                set(choice) <= {"required", "properties", "maxProperties"}
                for choice in choices
            ):
                continue
            base = {k: v for k, v in schema.items() if k != keyword}
            exclusive_keys = {key for choice in choices for key in choice.get("required", [])}
            variants = []
            for choice in choices:
                required = choice.get("required", [])
                excluded = set()
                if choice.get("maxProperties") == len(required):
                    excluded = base["properties"].keys() - set(required)
                elif keyword == "oneOf" and set(choice) == {"required"}:
                    excluded = exclusive_keys - set(required)
                overrides = choice.get("properties", {})
                properties = base["properties"].copy()
                for key, override in overrides.items():
                    properties[key] = False if override is False else {**properties[key], **override}
                for key in excluded:
                    properties[key] = False
                variants.append(render({
                    **base,
                    "required": [*base.get("required", []), *required],
                    "properties": properties,
                }, required_alternative=True))
            return " | ".join(variants)
        for key, joiner in [("oneOf", " | "), ("allOf", " & "), ("anyOf", " | ")]:
            if key in schema:
                return joiner.join(render(item) for item in schema[key])
        kind = schema["type"]
        if isinstance(kind, list):
            return " | ".join(render({"type": item}) for item in kind)
        if kind == "array":
            item = render(schema["items"])
            if required_alternative and schema.get("minItems") == 1:
                return f"[{item}, ...Array<{item}>]"
            return f"Array<{item}>"
        if kind == "object":
            fields = []
            properties = schema.get("properties", {})
            for key, value in properties.items():
                suffix = "" if key in schema.get("required", []) else "?"
                field = render(value, required_alternative=required_alternative).replace("\n", "\n  ")
                fields.append(f"  {key}{suffix}: {field};")
            # Map-shaped objects (for example state counts) keep an index signature;
            # additionalProperties: false stays a closed object. A type list such as
            # ["object", "null"] reaches this branch without the sibling keys, so a
            # propertyless object falls back to unknown values.
            extra = schema.get("additionalProperties")
            if isinstance(extra, dict):
                fields.append(f"  [key: string]: {render(extra).replace(chr(10), chr(10) + '  ')};")
            elif not properties:
                fields.append("  [key: string]: unknown;")
            return "{\n" + "\n".join(fields) + "\n}"
        return {"integer": "number", "number": "number", "string": "string", "boolean": "boolean", "null": "null"}[kind]

    def render_params(extras):
        fields = [
            f"  {key}{'' if required else '?'}: {render(schema)};"
            for key, (schema, required) in extras.items()
        ]
        return "{\n" + "\n".join(fields) + "\n}"

    def body_carries_etag(content):
        # Schemas that round-trip their tag (SsoConfig.etag) carry it in the JSON body.
        for media in content.values():
            schema = media["schema"]
            if "$ref" in schema:
                schema = components["schemas"][schema["$ref"].split("/")[-1]]
            if "etag" in schema.get("properties", {}):
                return True
        return False

    operations = []
    base = doc["servers"][0]["url"].split("{cluster}")[1]
    for path, method, status in [
        ("/auth/login", "post", "200"),
        ("/auth/logout", "post", "204"),
        ("/auth/session", "get", "200"),
        ("/me", "get", "200"),
        ("/me", "patch", "200"),
        ("/me/password", "post", "204"),
        ("/projects", "get", "200"),
        ("/auth/config", "get", "200"),
        ("/auth/oidc/authorize", "get", "302"),
        ("/auth/oidc/callback", "get", "302"),
        ("/admin/sign-in", "get", "200"),
        ("/admin/sign-in", "put", "200"),
        ("/admin/users", "get", "200"),
        ("/admin/users", "post", "201"),
        ("/admin/users/{user}", "patch", "200"),
        ("/admin/users/{user}", "delete", "204"),
        ("/admin/users/{user}/password", "post", "204"),
        ("/admin/settings", "get", "200"),
        ("/admin/settings", "patch", "200"),
        ("/admin/projects", "get", "200"),
        ("/admin/quota-defaults", "get", "200"),
        ("/admin/quota-defaults", "patch", "200"),
        # G17 dashboard reads: summary, live events and cluster status.
        ("/projects/{project}/summary", "get", "200"),
        ("/events", "get", "200"),
        ("/cluster/status", "get", "200"),
        # G15 SSH keys: the self list, one key's detail and its conditional delete.
        ("/me/ssh-keys", "get", "200"),
        ("/me/ssh-keys/{key}", "get", "200"),
        ("/me/ssh-keys/{key}", "delete", "204"),
        # O10 members: the viewer-only project member list; mutations stay elsewhere.
        ("/projects/{project}/members", "get", "200"),
        # G16 add SSH key, A12 edit user, G22 create project, O11 add member, O13 quotas.
        ("/me/ssh-keys", "post", "201"),
        ("/admin/users/{user}", "get", "200"),
        ("/projects", "post", "201"),
        # O15 project settings: the owner's read with its tag, the rename and the final,
        # guarded delete.
        ("/projects/{project}", "get", "200"),
        ("/projects/{project}", "patch", "200"),
        ("/projects/{project}", "delete", "204"),
        ("/accounts", "get", "200"),
        ("/projects/{project}/members", "post", "201"),
        # O12 change role and remove member keep one member's conditional writes beside the list.
        ("/projects/{project}/members/{account}", "patch", "200"),
        ("/projects/{project}/members/{account}", "delete", "204"),
        ("/projects/{project}/quotas", "get", "200"),
        ("/projects/{project}/quotas", "patch", "200"),
        # G23 operations, G11 notifications and A1 cluster overview.
        ("/projects/{project}/operations", "get", "200"),
        ("/operations/{operation}", "get", "200"),
        ("/operations/{operation}/cancel", "post", "200"),
        ("/notifications", "get", "200"),
        ("/notifications/read", "post", "204"),
        ("/admin/cluster", "get", "200"),
        # A9 cluster settings: the owner's read with its tag and the conditional patch.
        ("/admin/cluster/config", "get", "200"),
        ("/admin/cluster/config", "patch", "200"),
        # A3 nodes: the admin list, one node with its tag, and the conditional edit.
        ("/admin/nodes", "get", "200"),
        ("/admin/nodes/{node}", "get", "200"),
        ("/admin/nodes/{node}", "patch", "200"),
        ("/admin/nodes/{node}", "delete", "202"),
        # A4 shows the one-time enrollment command from the initial reply.
        ("/admin/join-tokens", "post", "201"),
        # A15 sizes: the self catalogue plus the admin create, edit and delete.
        ("/sizes", "get", "200"),
        ("/admin/sizes", "post", "201"),
        ("/admin/sizes/{size}", "patch", "200"),
        ("/admin/sizes/{size}", "delete", "204"),
        # A16 images: the catalog, its refresh/enable actions and the admin image list.
        ("/admin/image-catalog", "get", "200"),
        ("/admin/image-catalog/refresh", "post", "204"),
        ("/admin/image-catalog/{release}/enable", "post", "202"),
        ("/admin/image-destinations", "get", "200"),
        ("/admin/images", "get", "200"),
        ("/admin/images", "post", "202"),
        ("/admin/images/{image}/file", "put", "202"),
        ("/admin/images/{image}", "patch", "200"),
        ("/admin/images/{image}", "delete", "204"),
        # A17 recipes: the self list, the admin create/file/delete operations.
        ("/recipes", "get", "200"),
        ("/admin/recipes", "post", "201"),
        ("/admin/recipes/{recipe}/file", "get", "200"),
        ("/admin/recipes/{recipe}/file", "put", "200"),
        ("/admin/recipes/{recipe}", "delete", "204"),
        # A18 devices: the admin device list and its conditional assignment update.
        ("/admin/devices", "get", "200"),
        ("/admin/devices/{device}", "patch", "200"),
        # A8 supplies the storage pools for A45 row actions.
        ("/admin/storage-pools", "get", "200"),
        # A46 pool thresholds: the conditional threshold edit beside the A8 list.
        ("/admin/storage-pools/{pool}", "patch", "200"),
        # A19 network settings: the admin lists, versioned details and actions.
        ("/admin/reserved-ranges", "get", "200"),
        ("/admin/reserved-ranges/{range}", "get", "200"),
        ("/admin/ip-pools", "get", "200"),
        ("/admin/nodes/{node}/interfaces", "get", "200"),
        ("/admin/ip-pools", "post", "201"),
        ("/admin/ip-pools/{ip_pool}", "get", "200"),
        ("/admin/reserved-ranges", "post", "201"),
        ("/admin/reserved-ranges/{range}", "delete", "204"),
        ("/admin/ip-pools/{ip_pool}", "patch", "200"),
        ("/admin/ip-pools/{ip_pool}", "delete", "204"),
        ("/projects/{project}/orbs", "post", ("202", "200")),
        ("/projects/{project}/orbs", "get", "200"),
        ("/projects/{project}/orbs/{orb}", "get", "200"),
        ("/projects/{project}/orbs/{orb}/ssh-config", "get", "200"),
        ("/projects/{project}/orbs/{orb}/console", "get", "101"),
    ]:
        op = doc["paths"][path][method]
        name = op["operationId"]
        if "requestBody" in op:
            extras = {}
            for param in op.get("parameters", []):
                if "$ref" in param:
                    param = components["parameters"][param["$ref"].split("/")[-1]]
                # Conditional headers ride along the request, not the JSON body; the
                # dashboard client maps SsoConfig.etag onto If-Match for 412 handling.
                assert param["in"] in ("header", "path", "query"), name
                if param["in"] in ("path", "query"):
                    extras[param["name"]] = (param["schema"], param.get("required", False))
                    continue
                assert param["name"] in ("If-Match", "If-None-Match", "Idempotency-Key"), name
                if param["name"] == "If-None-Match":
                    continue
                if param["name"] == "If-Match" and body_carries_etag(op["requestBody"]["content"]):
                    continue
                extras["etag" if param["name"] == "If-Match" else "idempotency_key"] = (param["schema"], False)
            content = op["requestBody"]["content"]
            if "application/octet-stream" in content:
                # The client supplies the raw body separately from the generated parameters.
                request = "void"
            else:
                media = "application/json" if "application/json" in content else "application/merge-patch+json"
                request = render(content[media]["schema"])
            if extras:
                request = render_params(extras) + ("" if request == "void" else " & " + request)
        else:
            properties = {}
            required = []
            extras = {}
            for param in op.get("parameters", []):
                if "$ref" in param:
                    param = components["parameters"][param["$ref"].split("/")[-1]]
                # The dashboard uses uncached reads and does not send conditional headers.
                if param["in"] == "header" and param["name"] == "If-None-Match":
                    continue
                if param["in"] == "header" and param["name"] == "Last-Event-ID":
                    # SSE reconnects replay missed notifications; the client sends the id
                    # optionally, so it rides along the request instead of the body.
                    extras["last_event_id"] = (param["schema"], False)
                    continue
                if param["in"] == "header":
                    # Bodyless writes carry their concurrency tag and idempotency key
                    # outside the request.
                    assert param["name"] in ("If-Match", "Idempotency-Key"), name
                    extras["etag" if param["name"] == "If-Match" else "idempotency_key"] = (
                        param["schema"], False)
                    continue
                if param["in"] == "path":
                    extras[param["name"]] = (param["schema"], True)
                    continue
                assert param["in"] == "query"
                properties[param["name"]] = param["schema"]
                if param.get("required"):
                    required.append(param["name"])
            request = render({
                "type": "object", "properties": properties, "required": required,
            }) if properties else "void"
            if extras:
                request = render_params(extras) + ("" if request == "void" else " & " + request)
        redirect = f", status: {status}" if status == "302" else ""
        responses = []
        for code in (status,) if isinstance(status, str) else status:
            success = op["responses"][code]
            if "$ref" in success:
                success = components["responses"][success["$ref"].split("/")[-1]]
            # Bind a single non-JSON media type for SSE and text downloads.
            media = success.get("content", {})
            content = media.get("application/json", {}).get("schema")
            if content is None and len(media) == 1:
                content = next(iter(media.values())).get("schema")
            responses.append("void" if redirect or content is None else render(content))
        operations.append(f'  {name}: {{ method: "{method.upper()}", url: "{base}{path}"{redirect} }},')
        types[name[0].upper() + name[1:] + "Input"] = request
        types[name[0].upper() + name[1:] + "Output"] = " | ".join(responses)
    lines = ["// Generated by ci/dashboard_client.py from api/nephos-api.yaml.",
             "export const operations = {", *operations, "} as const;", ""]
    lines.extend(f"export type {name} = {body};" for name, body in types.items())
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    OUTPUT.write_text(generate(yaml.safe_load((ROOT / "api/nephos-api.yaml").read_text())))
