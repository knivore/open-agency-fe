## Build a portable read tool

Start with a service you control that returns a small JSON object such as `{"people":2,"motion":true}`. Give the repository a unique module ID. Create a file named `agency-module.json` at the repository root.

```json
{
  "schema_version": 1,
  "id": "room_feed_demo",
  "name": "Room Feed Demo",
  "version": "1.0.0",
  "tools": [{
    "name": "room_status",
    "description": "Read the latest occupancy and motion report for the room.",
    "source": "room"
  }]
}
```

## Bind the data source

The operator binds the alias to a fixed endpoint. A package author cannot supply arbitrary URLs through tool arguments. In the backend Compose environment for a feed running on the Docker Desktop host, use an entry like this one.

```dotenv
AGENCY_MODULE_SOURCES='{"room":"http://host.docker.internal:8787/status"}'
```

Replace the example endpoint with a reachable service. Keep the response under 64 KiB, omit secrets and expose only the fields that the model may see. Recreate the backend with the active overlays, then verify that Module Manager recognizes the alias.

## Review the release

Publish the manifest only after reviewing it for public distribution. Use the [installation flow](/docs/modules) with the repository URL and the exact approved commit. Grant `room_status` and verify `module.room_feed_demo.room_status` against the feed.

An unavailable source blocks a new grant. A conflicting ID belongs to another repository. Choose a new ID before publishing instead of replacing someone else's module. Use a new version and repeat review for subsequent changes.

## Choose a different execution model

A WebAssembly package can transform JSON in a restricted worker. For an external process with discoverable tools, consider [MCP](/docs/tools). A device listener or a credentialed service may require an operator-deployed Python pack.

A native pack runs with backend privileges. Declare read tools on its `OptionalModuleSpec` and point `service_refs["managed_read"]` at an asynchronous handler. Validate the owner and installation again at the point of access. Test missing credentials, a second account, disabled grants and reinstalling with old credentials. Review source as well as the contract digest.
