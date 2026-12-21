## Find the guide for your task

Start with [Installation](/docs/installation) if you are setting up Open Agency or [Troubleshooting](/docs/troubleshooting) if a request fails. The following links point to source guides on the main branch. For an older deployment, compare the guide with the code at the revision you installed.

## Assistant and connected devices

- [Main Agent behavior](https://github.com/knivore/open-agency/blob/main/docs/main-agent.md) and [the agent harness](https://github.com/knivore/open-agency/blob/main/docs/agent-harness.md) explain how a turn can lead to direct work, delegation or a review.
- The [model profile guide](https://github.com/knivore/open-agency/blob/main/docs/model-profiles.md) covers connections and presets. The [frontend Main Agent guide](https://github.com/knivore/open-agency-fe/blob/main/docs/main-agent.md) covers the chat interface.
- [Voice and camera](/docs/voice) covers the browser experience. The [speech service guide](https://github.com/knivore/open-agency/blob/main/docs/speech.md) covers transcription configuration.
- Choose the [Android Workspace app](https://github.com/knivore/open-agency-fe/blob/main/mobile/README.md) for the full interface on local Wi-Fi. The [Android voice companion](https://github.com/knivore/open-agency/blob/main/mobile/android/README.md) pairs to a conversation and supports a foreground microphone service.
- For a signed-in browser or local application, review [local access and pairing](https://github.com/knivore/open-agency/blob/main/docs/local-access-and-improvement.md) and the [browser lifecycle](https://github.com/knivore/open-agency/blob/main/docs/unified-browser.md).

## Workflows and agent design

- Start with [Build a workflow](/docs/workflows). The frontend guides cover [editing a workflow graph](https://github.com/knivore/open-agency-fe/blob/main/docs/workflow-graph.md), [monitoring a run](https://github.com/knivore/open-agency-fe/blob/main/docs/workflow-monitoring.md) and [token budgets and compaction](https://github.com/knivore/open-agency-fe/blob/main/docs/workflow-runtime-governance.md).
- To reuse instructions, compare [Markdown import](https://github.com/knivore/open-agency/blob/main/docs/agents-md-import.md) with [Persona Factory](https://github.com/knivore/open-agency/blob/main/docs/persona-factory.md). For scripted operations, use the [persona CLI and API walkthrough](https://github.com/knivore/open-agency/blob/main/docs/persona-factory-cli.md).
- Read [runtime adapters](https://github.com/knivore/open-agency/blob/main/docs/runtime-adapters.md) when execution behavior differs between frameworks. [Internal callbacks](https://github.com/knivore/open-agency/blob/main/docs/runtime/subagent-callbacks.md) report sub-agent progress. [Outbound webhooks](https://github.com/knivore/open-agency/blob/main/docs/runtime/outbound-webhooks.md) notify external systems.

## Memory, graphs and visualizations

- [Memory storage](https://github.com/knivore/open-agency/blob/main/docs/memory.md), [compact context](https://github.com/knivore/open-agency/blob/main/docs/compact-tool.md) and [embedding profiles](https://github.com/knivore/open-agency/blob/main/docs/embedding-agent.md) explain how a record can be reused.
- To investigate a result, follow the [Agency Graph user guide](https://github.com/knivore/open-agency-fe/blob/main/docs/agency-graph-user-guide.md). For implementation, pair the [graph model](https://github.com/knivore/open-agency/blob/main/docs/agency-graph-model.md) with the [frontend graph developer guide](https://github.com/knivore/open-agency-fe/blob/main/docs/agency-graph-developer-guide.md).
- The [Observatory documentation](https://github.com/knivore/open-agency-fe/blob/main/modules/observatory/docs/README.md) covers event streams, runtime visualization, layouts and embedding.

## Connectors, modules and protocols

- For messaging, use [Channels and devices](/docs/integrations), [delivery targets](https://github.com/knivore/open-agency-fe/blob/main/docs/integration-delivery-targets.md) and [multichannel operations](https://github.com/knivore/open-agency/blob/main/docs/multichannel-operations.md). To build a channel, follow the [adapter contract](https://github.com/knivore/open-agency/blob/main/docs/multichannel-channel-guide.md).
- For operator-managed credentials, review [OneCLI setup](https://github.com/knivore/open-agency/blob/main/docs/onecli-agency-setup.md) and [gateway operations](https://github.com/knivore/open-agency/blob/main/docs/onecli.md).
- For individual read grants, see [Install a module](/docs/modules) and [Home sensors](/docs/sensors). The [Smart Home](https://github.com/knivore/agency-modules/blob/main/agency-smart-home-pack/docs/smart-home.md) and [Physical Devices](https://github.com/knivore/agency-modules/blob/main/agency-physical-devices-pack/docs/physical-devices.md) guides describe the broader optional packs, including actions that require separate setup.
- For an extension, compare [Module authoring](/docs/authoring), the [Python pack contract](https://github.com/knivore/open-agency/blob/main/app/modules/README.md), [generated tools](https://github.com/knivore/open-agency/blob/main/docs/generated-tools.md) and [tool schemas](https://github.com/knivore/open-agency/blob/main/docs/tool-contracts.md).
- Use [Model Context Protocol](https://github.com/knivore/open-agency/blob/main/docs/mcp-integration.md) to connect a tool server such as [AI Media Lab MCP](https://github.com/knivore/agency-modules/blob/main/agency-ai-media-lab-mcp/README.md). Use [Agent2Agent](https://github.com/knivore/open-agency/blob/main/docs/a2a-integration.md) for communication with another agent.

## Development and operations

- Begin with [Local development](/docs/development). Follow a browser request through the [frontend API client](https://github.com/knivore/open-agency-fe/blob/main/docs/frontend-api-client.md) and the [backend API boundary](https://github.com/knivore/open-agency/blob/main/docs/frontend-api.md).
- Use the [platform runbook](https://github.com/knivore/open-agency/blob/main/docs/runbook.md) and [database guide](https://github.com/knivore/open-agency/blob/main/docs/database.md) for service recovery and storage changes. Check the active deployment's overrides before recreating services.
- For verification, choose a suite from [Testing](https://github.com/knivore/open-agency/blob/main/docs/testing.md) or a model comparison from [Evaluations](https://github.com/knivore/open-agency/blob/main/evals/README.md). A historical trial describes the hardware, model and input used for that trial.
