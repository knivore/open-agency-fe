import type { Metadata } from 'next';
import CodingWorkspace from '@/components/conversations/CodingWorkspace';

export const metadata: Metadata = {
  title: 'Coding | Open Agency',
};

export default async function CodingPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  // A graph review resumes the thread for the selected repository only.
  const project = (await searchParams).project === 'frontend' ? 'frontend' : 'backend';
  return <CodingWorkspace key={project} initialProject={project} />;
}
