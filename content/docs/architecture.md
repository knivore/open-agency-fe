## Follow a request through Open Agency

Suppose you ask your main agent, “How many people did the study sensor last report, and when?” The answer needs evidence from a particular source. A model can interpret the question and explain the reading. The sensor supplies the measurement.

1. **The frontend sends the question.** [Assistant](/assistant) opens a conversation in the signed-in account. The Next.js frontend handles the browser session. The FastAPI backend checks identity and access to the conversation before accepting a message.
2. **The Main Agent prepares the turn.** Its model profile determines which model receives the prompt. The backend assembles relevant conversation context, retrieved [memory](/docs/memory) and authorized capabilities. A direct writing task may finish without any tool calls.
3. **The model chooses a method.** Your main agent can discover operations through `agency_capability`. When the owner has granted a study sensor, the model can request that reading. Enabling the module with no tools checked leaves the reading unavailable.
4. **The runtime checks the request.** It validates the arguments and applies the tool's access rules. The managed module verifies the current installation and grant before invoking the adapter. A changed permission can invalidate a tool that appeared earlier in the conversation.
5. **The adapter returns evidence.** For a sensor module, the adapter reads one mapped entity. The result can include a room, count and update time. A missing reading should be reported as unknown. Check the tool result before relying on the answer.

## Choose a conversation or a workflow

Use a conversation for a question whose next step depends on the answer. Use a [workflow](/docs/workflows) when you need to repeat the same inputs, roles, checks and outputs. For example, a weekly editorial review can assign a draft to one agent and a fact check to another. The extra setup buys you a saved definition and an inspectable execution.

The backend keeps a common workflow definition. A runtime adapter translates it into the execution framework's representation. This keeps provider-specific details out of the editor. Frameworks can still differ in supported operations, so test the selected adapter with a small input before scheduling a run.

A conversation can link to a workflow execution. In [Runs](/runs), check the execution status, events, artifacts and pending approvals. A direct conversation tool call can have a receipt in the conversation without a separate workflow run.

## Decide where a capability belongs

- **Inside the app.** Shared behavior such as account checks, approval handling and execution evidence belongs in the backend. This keeps the same rules in effect across browser, voice and API requests.
- **In a module.** Use a narrow adapter for an optional capability with a clear input and result. A portable JSON feed is simple to operate. A native pack can support device sessions and storage, but its code runs with backend privileges and requires operator review.
- **In a separate service.** Camera detection and hardware drivers have their own dependencies and lifecycle. A detector can publish a count while the main agent reads only that count. This reduces data sent to the model and allows the detector to run independently.

## Trace a missing result

Check the first layer that lacks evidence. If a message never appeared, check sign-in and backend health. If there is no tool call, check the active [model](/docs/models), account and grants. If a tool ran but returned unknown, check the source service. If a workflow paused, inspect its review request before retrying. Retrying an external action can repeat a side effect.

See the [backend architecture](https://github.com/knivore/open-agency/blob/main/docs/architecture.md) for code locations and [permissions](/docs/permissions) for the checks at each boundary.
