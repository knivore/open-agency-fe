import { redirect } from 'next/navigation';
import { workspaceHref } from '@/components/workspace/workspaceHref';
import RunsWorkspace from '@/components/runs/components/RunsWorkspace';

export default async function RunsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (params.view === 'observatory' || params.view === 'office')
    redirect(workspaceHref(params));
  return <RunsWorkspace />;
}
