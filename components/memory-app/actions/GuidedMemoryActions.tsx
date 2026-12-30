import { BrainCircuit } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Input } from '@/components/library/shadcn/input';
import { useGuidedMemory, type GuidedAction } from './useGuidedMemory';
import { PreferenceForm, WorkspaceNoteForm } from './PreferenceForm';
import { DecisionForm, CommitmentForm } from './CommitmentForm';
import { CustomMemoryForm, CorrectionForm } from './CustomMemoryForm';

export function GuidedMemoryActions(props: Parameters<typeof useGuidedMemory>[0]) {
  const model = useGuidedMemory(props);
  const { setAction, setError, action, confirmed, setConfirmed, isPending, error } = model;
  return (
    <Card className="border-dashed border-neutral-300 bg-neutral-50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <BrainCircuit className="h-5 w-5" />
          Guided memory actions
        </CardTitle>
        <CardDescription>
          Use task-based flows instead of raw row creation. This keeps memory entry closer to how
          the backend actually uses durable memory.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[
            ['preference', 'Add preference'],
            ['workspace_note', 'Add workspace note'],
            ['decision', 'Add decision'],
            ['task_commitment', 'Add task commitment'],
            ['custom_memory', 'Advanced custom'],
            ['correct_memory', 'Correct a memory'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setAction(key as GuidedAction);
                setError(null);
              }}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                action === key
                  ? 'agency-gradient border-primary-500 text-white'
                  : 'border-primary-200 bg-white text-slate-700 hover:bg-primary-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <PreferenceForm model={model} />
        <WorkspaceNoteForm model={model} />
        <DecisionForm model={model} />
        <CommitmentForm model={model} />
        <CustomMemoryForm model={model} />
        <CorrectionForm model={model} />
        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <Input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            disabled={isPending}
          />
          Confirm sensitive write or correction when applicable
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
