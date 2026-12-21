import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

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
        'Give JARVIS a small task and check the answer before connecting tools.',
      ],
      [
        'models',
        'Connect your first model',
        'Select a provider, test a model profile and assign it to your main agent.',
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
      [
        'voice',
        'Voice and camera',
        'Pair the voice companion and test an interactive camera session.',
      ],
      [
        'sensors',
        'Home sensors',
        'Connect a paired device or read selected Home Assistant entities.',
      ],
      [
        'integrations',
        'Channels and devices',
        'Route a notification to a verified destination and pair a mobile client.',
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

export const handbook = () =>
  Promise.all(
    pages.map(async (page) => ({
      ...page,
      text: await readFile(join(process.cwd(), 'content', 'docs', page.slug + '.md'), 'utf8'),
    }))
  );
