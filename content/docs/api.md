## Choose the backend URL

The default local API origin is `http://localhost:8000`. The frontend runs on port `3000` and serves this handbook. Use the backend origin for the requests below. If your operator changed the ports or placed the backend behind a proxy, use the address they provide.

Check basic connectivity first. This request needs no token.

```sh
curl -i http://localhost:8000/health
```

A successful response tells you the backend is responding. Check `GET /setup/status` separately for onboarding state. A healthy server can still need an administrator or model profile.

On a non-production backend, open `/docs` for Swagger UI, `/redoc` for ReDoc or `/openapi.json` for the machine-readable schema. These routes are disabled in production. Use the schema from a matching development build when checking an integration against a deployed version.

## Make a read-only request

In [Profile](/profile#automation-keys), expand **Automation keys**. Select `conversations:read`, clear the default workflow execution scope, then create a key. Copy it when shown. Use a test account with access only to the data you need.

The following Python example prompts for the key without echoing it. It prints a count instead of conversation text. Run it in a terminal with `httpx` installed, such as an activated backend development environment.

```python
from getpass import getpass

import httpx

key = getpass("Open Agency automation key: ").strip()
with httpx.Client(
    base_url="http://localhost:8000",
    headers={"Authorization": f"Bearer {key}"},
    timeout=10,
    trust_env=False,
) as client:
    response = client.get("/conversations")
    response.raise_for_status()
    print("Visible conversations:", len(response.json()["items"]))
```

A count of zero is valid for a new account. An administrator may see conversations across accounts. Use HTTPS outside loopback and keep keys out of URLs, logs and source control. Revoke the test key in Profile when finished.

## Select an endpoint and scope

- `GET /conversations` returns an object containing `items`. Use `conversations:read`.
- `GET /conversations/{id}/messages` returns the selected conversation's messages. Replace `{id}` with a conversation ID accessible to the caller. The same read scope applies.
- `POST /conversations` creates a record. Use `conversations:write`. The returned `id` identifies the new conversation.
- `POST /conversations/{id}/messages` submits a turn with `conversations:write`. This can invoke a model or tools. Confirm the intended account and conversation before sending.
- `GET /modules` lists installed modules, available local packs and setup hints. It requires an active administrator's bearer key with `integrations:write`, even for a catalog read. See [Module Manager](/docs/modules) for the review and grant process.

For example, to create an empty conversation with a separate write-scoped key, send this JSON body to `POST /conversations` with `Content-Type: application/json`.

```json
{
  "title": "Integration check",
  "channel_type": "api"
}
```

Creating the record and submitting a message are separate operations. If a request times out after submission, inspect the conversation or execution before repeating it.

## Interpret an error

Read the HTTP status first. The JSON `detail` field can contain a string, a structured object or validation issues.

- **401 Unauthorized** usually means that authentication is missing, expired or invalid. Verify the bearer header and the key's status.
- **403 Forbidden** indicates an access check failed. For scope failures, compare `detail.missingScopes` with the scopes granted to the key. Check account role and resource ownership before requesting more access.
- **404 Not Found** can indicate an invalid ID, an inaccessible resource or a route absent from this deployment.
- **409 Conflict** during a module update can mean the reviewed revision has changed. Refresh the catalog and review the new contract.
- **422 Unprocessable Entity** indicates invalid input. Check the field names, nesting and types against the schema.
- **503 Service Unavailable** when creating a conversation can indicate incomplete Main Agent or model setup. Check [Models](/models) and [troubleshooting](/docs/troubleshooting).

For service boundaries and authentication decisions, see [Architecture](/docs/architecture) and [Permissions](/docs/permissions).
