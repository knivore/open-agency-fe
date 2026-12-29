## Choose an integration path

- For an existing tool, inspect the agent's available capabilities in [Agents](/agents) and its execution policy.
- To use a paired browser or desktop client, open [Local access](/integrations/local-access). Pair only the machine you intend to control.
- For a public repository containing `agency-module.json`, follow [Install a module](/docs/modules).
- For a server exposing Model Context Protocol tools, use MCP discovery. The AI Media Lab MCP project follows this path.
- For optional modules, [review the permissions](/docs/permissions) before granting each tool.

## Try one local read

Open [Local access](/integrations/local-access), follow the pairing instructions for your browser and verify that the intended device is connected. Open a tab containing only public information. Ask your main agent to report the title of that tab using the paired browser. Do not authorize navigation, form submission or file access for this test.

Compare the title with the tool result. Disconnect the client and ask again in a new conversation. The second request should report that live access is unavailable.

## Discover an MCP server

For operators, configure the trusted server command in the backend allowlist and create an enabled server definition. Use credential references for secrets. The supported local path starts the server over standard input and output.

Call `POST /mcp-servers/discover` with appropriate administrator access. Check the resulting tool definitions and grant only the capabilities required. Discovery lists tools. A successful call still depends on the server, credentials and [execution policy](/docs/permissions).

Read the [MCP integration contract](https://github.com/knivore/open-agency/blob/main/docs/mcp-integration.md) before exposing a new server.
