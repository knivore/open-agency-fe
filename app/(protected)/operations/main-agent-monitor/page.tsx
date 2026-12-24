import MainAgentMonitorWorkspace from '@/components/main-agent-monitor/MainAgentMonitorWorkspace';

export default async function MainAgentMonitorOperationsPage({
  searchParams,
}: {
  searchParams: Promise<{ approval?: string | string[] }>;
}) {
  const { approval } = await searchParams;
  const request = typeof approval === 'string' && approval ? approval : undefined;
  return <MainAgentMonitorWorkspace key={request} initialRequest={request} />;
}
