## The site does not open

Start with [backend health](http://localhost:8000/health) and [the frontend](http://localhost:3000/docs) on the host. If only the second fails, check the sibling frontend checkout, port 3000 and frontend logs. If both fail, verify Docker is running and check service status from the backend folder.

```powershell
.\run-windows.cmd status
.\run-windows.cmd logs
```

On macOS or Linux use `./agency status` and `./agency logs`. Check the first failed service or migration before restarting. A fresh browser may need [Setup](/setup) or [Sign in](/login).

## The assistant does not respond

Try a short text question without tools. Verify the main agent has an enabled model profile, then test the endpoint from the backend's network. A successful request from the host alone does not prove a container can reach it. If only voice fails, test transcription and playback separately.

## A tool is missing

1. Check the signed-in account. A different administrator does not inherit your grants.
2. Inspect the module status and selected permissions. A changed configuration can require review. A local pack marked unavailable may be missing its Compose overlay.
3. Start a new turn after saving grants. Check for a tool call, tool result and any pending approval. If the result is unknown, inspect the upstream service before asking the model to retry.

## A workflow stopped

Open [Runs](/runs) and find the first task without a successful result. Check input bindings, assigned agent and model, approval state and runtime events. Inspect [Diagnostics](/operations/diagnostics) for service failures. Before retrying, identify side effects already completed, especially sent messages.

## A scheduled workflow did not start

Compare the expected start time with the schedule’s time zone and next run in [Workflows](/workflows). Confirm the schedule is enabled, then look in [Runs](/runs) for an execution at that time.

- If there is an execution, inspect its first failed task or pending approval. Check the inputs, model, and credentials before retrying.
- If there is no execution, check backend health in [Diagnostics](/operations/diagnostics) and confirm the selected [runtime adapter](/docs/workspace) is available. Check for delayed or queued runs before starting one manually.

## Collect a useful report

Record the timestamp, version, route, execution ID, expected behavior and first error. Remove personal data, tokens, pairing links, camera addresses and private prompts from logs. Use the [runbook](https://github.com/knivore/open-agency/blob/main/docs/runbook.md) for backup and recovery. Preserve volumes and deployment configuration while investigating.
