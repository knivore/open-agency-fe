import { pages } from './catalog';

function guide(slug: (typeof pages)[number]['slug']) {
  const page = pages.find((item) => item.slug === slug);
  if (!page) throw new Error('Missing FAQ guide: ' + slug);
  return page;
}

// These IDs preserve published answer links even when a question is reworded.
export const faqGroups = [
  {
    title: 'Getting started',
    items: [
      {
        id: 'faq-what-is-open-agency',
        guide: guide('architecture'),
        question: 'What is Open Agency?',
        answer:
          'Open Agency is a local operating harness for designing agentic workflows, assigning reusable agents and personas, connecting models and tools, and following executions from start to finish.',
      },
      {
        id: 'faq-where-should-i-begin-after-setup',
        guide: guide('first-conversation'),
        question: 'Where should I begin after setup?',
        answer:
          'Start in Models to confirm a runnable model profile, create or review an Agent, then open Workflows to connect tasks, agents, tools, and runtime settings. Run the workflow once with a small test input before adding a schedule.',
      },
      {
        id: 'faq-what-is-the-difference-between-an-agent-persona-and-workflow',
        guide: guide('agents'),
        question: 'What is the difference between an agent, persona, and workflow?',
        answer:
          'An agent defines a runnable role and its capabilities. A persona captures reusable identity, expertise, and behavior. A workflow coordinates tasks, agents, tools, dependencies, inputs, memory, governance, and execution settings into one repeatable process.',
      },
    ],
  },
  {
    title: 'Runs and operations',
    items: [
      {
        id: 'faq-where-can-i-see-why-a-run-failed',
        guide: guide('troubleshooting'),
        question: 'Where can I see why a run failed?',
        answer:
          'Open Runs, select the affected session, and review its event timeline, task state, logs, tool activity, artifacts, and approvals. Use Operations → Diagnostics when the failure appears to involve backend health or connectivity rather than workflow logic.',
      },
      {
        id: 'faq-why-is-a-workflow-not-running-on-schedule',
        guide: guide('troubleshooting'),
        question: 'Why is a workflow not running on schedule?',
        answer:
          'Confirm the schedule is enabled, has a valid timezone and next-fire time, and that the workflow still has a runnable runtime adapter and model. Then check backend health and the latest run history for rejected inputs, missing credentials, or governance blocks.',
      },
      {
        id: 'faq-what-does-the-main-agent-monitor-do',
        guide: guide('permissions'),
        question: 'What does the main-agent monitor do?',
        answer:
          'The monitor shows the main agent’s current supervisory work, recent activity, and state transitions. Use the Assistant for conversation and approvals, and Runs for execution-level evidence.',
      },
    ],
  },
  {
    title: 'Integrations and security',
    items: [
      {
        id: 'faq-how-do-i-set-up-an-integration',
        guide: guide('tools'),
        question: 'How do I set up an integration?',
        answer:
          'Open Integrations, choose the service, then follow the fields shown for that connector. Save the credential, run the built-in connection test, and only attach it to a workflow after the test reports healthy. If a required backend capability is missing, Ask Assistant can explain what this install needs.',
      },
      {
        id: 'faq-how-do-i-connect-an-llm-model',
        guide: guide('models'),
        question: 'How do I connect an LLM model?',
        answer:
          'Open Models and choose Add Model. Select or create the provider connection, enter the model name, save the preset, and confirm its capability labels match the workflow—especially tools, structured output, vision, and streaming. Start with one model and add fallbacks only after the primary path works.',
      },
      {
        id: 'faq-how-do-i-connect-an-mcp-server',
        guide: guide('tools'),
        question: 'How do I connect an MCP server?',
        answer:
          'Open Integrations and choose the MCP category. Pick the supported transport, provide the server address or local command requested by the form, save it, and run the connection test. Review the discovered capabilities before assigning the server to an agent or workflow.',
      },
      {
        id: 'faq-how-do-i-connect-home-assistant',
        guide: guide('modules'),
        question: 'How do I connect Home Assistant?',
        answer:
          'Open Smart Home from Setup. Confirm the Home Assistant base URL and long-lived access token, save the connection, then verify one harmless entity before using it in a workflow. Keep command-capable devices behind the approval and allowlist controls shown by Open Agency.',
      },
      {
        id: 'faq-where-are-integration-secrets-stored',
        guide: guide('permissions'),
        question: 'Where are integration secrets stored?',
        answer:
          'Open Agency stores connector secrets through its configured credential path and references them by credential or installation id. Secret values should not be copied into workflow descriptions, prompts, logs, or guide notes.',
      },
      {
        id: 'faq-why-is-an-integration-setup-action-unavailable',
        guide: guide('troubleshooting'),
        question: 'Why is an integration setup action unavailable?',
        answer:
          'Some connectors depend on a backend module or provider capability. Open Agency keeps unavailable actions disabled and shows what is missing. Open Assistant if you want the Main Agent to explain the next step for this install.',
      },
      {
        id: 'faq-how-should-i-test-a-new-connector-safely',
        guide: guide('permissions'),
        question: 'How should I test a new connector safely?',
        answer:
          'Start with the smallest allowed workspace, channel, device, or account. Apply a narrow allowlist, use the connector test action, confirm both an allowed and blocked case, and only then expand access or attach it to an automated workflow.',
      },
    ],
  },
  {
    title: 'Interface and preferences',
    items: [
      {
        id: 'faq-does-open-agency-remember-light-or-dark-mode',
        guide: guide('workspace'),
        question: 'Does Open Agency remember light or dark mode?',
        answer:
          'Yes. Your theme preference is stored in this browser. On a browser without a saved preference, Open Agency follows the operating system theme.',
      },
      {
        id: 'faq-why-do-i-see-different-navigation-items-from-another-install',
        guide: guide('workspace'),
        question: 'Why do I see different navigation items from another install?',
        answer:
          'Open Agency hides module-specific pages when the local backend says that capability is unavailable. Diagnostics can also be shown or hidden from Profile preferences.',
      },
    ],
  },
];

export const faqEntries = faqGroups.flatMap(({ title, items }) =>
  items.map(({ id, question, answer }) => ({
    title: question,
    href: '/docs/faq#' + id,
    section: 'FAQ',
    terms: ['FAQ', title, question, answer].join(' ').toLowerCase(),
  }))
);
