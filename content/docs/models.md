## Pick a connection

A **connection** stores the address and authentication used to reach a provider. A **model profile** chooses a model on that connection and its runtime settings. You can reuse one connection across several profiles.

For your first model, open [Setup](/setup). On a configured installation, use [Models](/models) to review or add a profile. Start with a text model before testing voice, vision or tools.

## Discover available models

Open **Available models** in [Models](/models) to search live lists from your connections. Use **Without presets** to find models you have not saved. The page checks each connection on opening and every five minutes while visible. Refresh one connection to check immediately after adding a model. A provider with no live list is marked **Unverified**.

Choose **Use model** to create a preset or switch a preset on the same connection. Switching affects every agent and workflow that uses that preset. Review the selected model and confirm the change. Refreshing the catalog never switches a preset. A **Missing from live list** badge is a reason to check a preset, since some providers omit private aliases. Check tool and vision support before assigning work.

## Use local Ollama

1. Start Ollama on the model host. Run `ollama list` and copy one installed model name, including its tag.
2. Check [the local model list](http://localhost:11434/api/tags) on that host. If it is empty, download a suitable model before continuing.
3. Select the Ollama connection and enter the exact model name. A backend running in Docker Desktop typically reaches the host at `http://host.docker.internal:11434`. A native backend on the same machine can use `http://127.0.0.1:11434`.
4. Save the profile and select it for the main agent during setup. On an existing installation, check the assigned model in [Agents](/agents) before changing the default.

## Use a hosted provider

Select the provider that matches the endpoint. Save its credential using the connection controls. Keep keys out of prompts, model names and repository files. Confirm the account has access to the selected model. Review where conversation text, retrieved documents and sensor readings will be sent.

## Verify the selection

Ask [Assistant](/assistant) for a one-sentence answer. If text works but tools fail, verify that the selected model and adapter support tool calls, then check [permissions](/docs/permissions). A missing model tag, an unreachable host and insufficient device memory require different fixes. Inspect [Diagnostics](/operations/diagnostics) for the first error.
