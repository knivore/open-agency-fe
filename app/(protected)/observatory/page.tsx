import { redirect } from 'next/navigation';
import { workspaceHref } from '@/components/workspace/workspaceHref';

export default async function ObservatoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(workspaceHref(await searchParams));
}
