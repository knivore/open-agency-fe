import type { Metadata } from 'next';
import CodingWorkspace from '@/components/conversations/CodingWorkspace';

export const metadata: Metadata = {
  title: 'Coding | Open Agency',
};

export default function CodingPage() {
  return <CodingWorkspace />;
}
