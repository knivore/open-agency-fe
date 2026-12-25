import type { Agent, AgentDefinition } from '@/types/agents';

// Only the resulting department travels with the seating request. In particular,
// never forward prompts, workflow content, conversation history or tool inputs.
export const departments = [
  'Engineering',
  'Quality Assurance',
  'Operations',
  'Research',
  'Creative',
  'Leadership',
  'Support',
  'Finance',
  'Marketing',
  'People',
  'Healthcare',
  'General',
] as const;
export type Department = (typeof departments)[number];

const specialties: [Department, RegExp][] = [
  [
    'Healthcare',
    /\b(medical|healthcare|clinical|nurse|physician|doctor|patient|pharmac\w+|radiolog\w+)\b/i,
  ],
  [
    'Finance',
    /\b(finance|financial|payroll|auditor|accountant|accounting|budget\w*|invoices?|bookkeep\w*)\b/i,
  ],
  ['People', /\b(hr|hiring|human resources|recruit\w*|people operations|training|onboarding)\b/i],
  [
    'Support',
    /\b(reception\w*|support|customer service|front desk|helpdesk|help desk|concierge|admissions|voice companion|live camera and voice)\b/i,
  ],
  [
    'Marketing',
    /\b(marketing|sales|campaigns?|seo|advertis\w*|business development|social media)\b/i,
  ],
  [
    'Operations',
    /\b(operations?|incident\w*|devops|sre|infrastructure|deployment\w*|deploy\w*|security|monitoring|logistics|maintenance|admin\w*|it ops)\b/i,
  ],
  [
    'Quality Assurance',
    /\b(qa|quality assurance|eval(?:uation)? judge|test harness|harness trial|capability tests?|test(?:ing)? engineer|software tester)\b/i,
  ],
  [
    'Research',
    /\b(research\w*|analys\w*|analyz\w*|analytics|scientist\w*|data science|investigat\w*|literature|source verification|fact check(?:er|ing)?|archiv\w*)\b/i,
  ],
  [
    'Creative',
    /\b(design\w*|illustrat\w*|writer\w*|writing|editor\w*|content|copywriting|artist\w*|branding|ux|ui|video|graphics?|creative|animation|music\w*)\b/i,
  ],
  [
    'Engineering',
    /\b(engineer\w*|develop\w*|software|frontend|backend|full stack|program\w*|code\w*|coding|debug\w*|embeddings?|vectorization|testing|tests|tester|architect\w*|refactor\w*)\b/i,
  ],
  [
    'Leadership',
    /\b(chief|ceo|cto|coo|leadership|director|executive|manager|orchestrat\w*|supervisor|coordinat\w*|delegat\w*|strateg\w*|planning|approvals?)\b/i,
  ],
];

type Profile = Pick<Agent, 'name' | 'role' | 'description'> &
  Partial<Pick<Agent, 'config'>> &
  Pick<AgentDefinition, 'metadata' | 'objective'>;

export function departmentFor(agent: Profile, main = false): Department {
  const metadata = agent.config?.metadata ?? agent.metadata;
  const duties = metadata?.responsibilities;
  for (const value of [
    metadata?.department,
    metadata?.team,
    agent.role,
    Array.isArray(duties) ? duties.join(' ') : duties,
    // Some service profiles expose a machine-readable specialty and no job description.
    metadata?.runtime_role,
    metadata?.agent_kind,
    metadata?.purpose,
    agent.objective,
    agent.description,
    agent.name,
  ]) {
    if (typeof value !== 'string') continue;
    const label = value.replace(/[_-]+/g, ' ').trim();
    const exact = departments.find((d) => d.toLowerCase() === label.toLowerCase());
    if (/^evaluation$/i.test(label)) return 'Quality Assurance';
    const match = exact ?? specialties.find(([, test]) => test.test(label))?.[0];
    if (match) return match;
  }
  return main ? 'Leadership' : 'General';
}

const rooms: Record<Department, RegExp> = {
  Engineering: /engineering|software|development|runtime lab|server|workshop|technical/i,
  'Quality Assurance': /quality assurance|test (?:lab|room)|war room|validation|\bqa\b/i,
  Operations: /operations|war room|command|infrastructure|security|logistics|control room/i,
  Research: /research|lab\b|analytics|library|archive|reading|data science/i,
  Creative: /creative|studio|design|art room|media|broadcast/i,
  Leadership: /executive|director|management|leadership|boardroom|planning|throne/i,
  Support: /reception|admissions|support|welcome|help desk|lobby/i,
  Finance: /finance|accounting|audit|vault|treasury/i,
  Marketing: /marketing|sales|market|campaign|shop/i,
  People: /training|human resources|seminar|recruitment|people team/i,
  Healthcare: /clinical|imaging|ward|pharmacy|paediatrics|medical|hospital/i,
  General: /common work|shared office|workspace/i,
};
export function suitableRoom(department: Department, name: string) {
  return rooms[department].test(name);
}
