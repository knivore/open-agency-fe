// Only the reviewed handbooks below are public. Never resolve request paths against a checkout.
export const sections = [
  [
    'Getting started',
    [
      [
        'installation',
        'Installation',
        'Run the local stack, create your administrator and finish setup.',
      ],
      [
        'first-conversation',
        'First conversation',
        'Give your main agent a small task and check the answer before connecting tools.',
      ],
      [
        'models',
        'Connect your first model',
        'Select a provider, test a model profile and assign it to your main agent.',
      ],
      [
        'faq',
        'FAQ',
        'Frequently asked questions about setup, runs, integrations, and preferences.',
      ],
    ],
  ],
  [
    'Tutorials',
    [
      [
        'workflows',
        'Build a workflow',
        'Turn a repeatable editing task into a workflow and inspect its run.',
      ],
      [
        'tools',
        'Connect a tool',
        'Choose between a built-in tool, a connector, an MCP server and a module.',
      ],
      [
        'modules',
        'Install a module',
        'Review a release, grant one permission and verify revocation.',
      ],
    ],
  ],
  [
    'Concepts',
    [
      [
        'architecture',
        'Architecture',
        'Follow a request through the system and understand the design decisions behind it.',
      ],
      [
        'agents',
        'Agents and personas',
        'Decide when to use the main agent, a specialist, a goal or an operator.',
      ],
      [
        'memory',
        'Memory',
        'Understand conversation context, retrieval, personal memory and the graph.',
      ],
      [
        'permissions',
        'Permissions',
        'Separate account access, model visibility and approval for actions.',
      ],
    ],
  ],
  [
    'Developers',
    [
      [
        'development',
        'Local development',
        'Find the right code, run targeted checks and contribute a change.',
      ],
      [
        'api',
        'API reference',
        'Call the backend directly and interpret authentication and validation errors.',
      ],
      [
        'authoring',
        'Module authoring',
        'Build a small JSON feed module and understand the native pack boundary.',
      ],
    ],
  ],
  [
    'Operations',
    [
      [
        'workspace',
        'Workspace, runtime and Observatory',
        'Read the workspace dashboard, manage runtime adapters, run coding sessions and watch agents in the Observatory.',
      ],
      [
        'behavior-profiles',
        'Behavior profiles',
        'Create, review, change and retire model presets, and find out why a preset has no effect.',
      ],
      [
        'troubleshooting',
        'Troubleshooting',
        'Find the first failed step and recover without resetting your workspace.',
      ],
      [
        'reference',
        'Further reading',
        'Explore the backend, frontend and optional pack guides by topic.',
      ],
    ],
  ],
] as const;

export const pages = sections.flatMap(([section, items]) =>
  items.map(([slug, title, description]) => ({
    section,
    slug,
    title,
    description,
    href: '/docs/' + slug,
  }))
);
