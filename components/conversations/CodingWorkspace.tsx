'use client';

import { useState } from 'react';
import PageHeader from '@/components/app-shell/PageHeader';
import ConversationWorkspace from '@/components/conversations/ConversationWorkspace';
import { NativeSelect } from '@/components/library/shadcn/select';

export type CodingProject = 'backend' | 'frontend';
export type CodingMode = 'work' | 'plan';

export default function CodingWorkspace({ initialProject = 'backend' }: { initialProject?: CodingProject }) {
  const [project, setProject] = useState<CodingProject>(initialProject);
  const [mode, setMode] = useState<CodingMode>('work');

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <PageHeader
        title="Coding"
        tone="agent"
        compact
        actions={
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-40 gap-1 text-xs font-medium text-muted-foreground">
              Repository
              <NativeSelect value={project} onChange={(event) => setProject(event.target.value as CodingProject)}>
                <option value="backend">Open Agency backend</option>
                <option value="frontend">Open Agency frontend</option>
              </NativeSelect>
            </label>
            <label className="grid min-w-28 gap-1 text-xs font-medium text-muted-foreground">
              Task mode
              <NativeSelect value={mode} onChange={(event) => setMode(event.target.value as CodingMode)}>
                <option value="work">Work</option>
                <option value="plan">Plan only</option>
              </NativeSelect>
            </label>
          </div>
        }
      />
      <ConversationWorkspace key={project} codingWorkspace={{ project, mode }} />
    </section>
  );
}
