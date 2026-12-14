import { useId, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { Textarea } from '@/components/library/shadcn/textarea';
import { personasApi } from '@/lib/api/backend/personas';
import type { SkillEvaluationAnswer, SkillEvaluationRequest, SkillEvaluationResult, SkillTerminalFixture } from '@/types/personas';

function parseExpected(value: string) {
  let object: SkillEvaluationRequest['task']['expected'];
  try {
    object = JSON.parse(value);
  } catch {
    throw new Error('Enter an expected JSON object for each case, such as {"count": 3}.');
  }
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw new Error('Enter an expected JSON object for each case.');
  }
  return object;
}

function parseFixture(value: string): SkillTerminalFixture | undefined {
  if (!value.trim()) return;
  try {
    const fixture = JSON.parse(value) as SkillTerminalFixture;
    if (typeof fixture?.required_file === 'string' && fixture.files && !Array.isArray(fixture.files)
      && typeof fixture.files[fixture.required_file] === 'string'
      && Object.values(fixture.files).every((content) => typeof content === 'string')) {
      return fixture;
    }
  } catch {
    // The form uses the same guidance for a malformed object and missing file.
  }
  throw new Error('Enter a fixture JSON object with a required_file and a files object containing that file.');
}

function EvaluationAnswer({ label, answer }: { label: string; answer: SkillEvaluationAnswer }) {
  return (
    <div className="space-y-1">
      <p className="break-words">{label} {answer.passed ? 'passed' : 'failed'} · {JSON.stringify(answer.actual)}</p>
      {answer.tool_receipts ? (
        <ul className="ml-4 list-disc text-muted-foreground">
          {answer.required_read_verified === false ? <li>Required terminal read was not verified.</li> : null}
          {answer.tool_receipts.map((receipt, index) => (
            <li key={index} className="break-words">
              {receipt.command ? <code>{receipt.command}</code> : 'Terminal call'}
              {' · '}{receipt.status === 'ok' ? 'read verified' : receipt.status}
              {receipt.exit_code != null ? ' · exit ' + receipt.exit_code : ''}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function LearnedSkillEvaluation({
  runId,
  procedureTitle,
  result,
  approved,
  onEvaluated,
}: {
  runId: string;
  procedureTitle: string;
  result?: SkillEvaluationResult;
  approved: boolean;
  onEvaluated: (result: SkillEvaluationResult) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(result?.title ?? procedureTitle);
  const [triggers, setTriggers] = useState(result?.triggers.join(', ') ?? '');
  const [task, setTask] = useState(result?.cases[0]?.request ?? '');
  const [taskExpected, setTaskExpected] = useState(
    result?.cases[0] ? JSON.stringify(result.cases[0].expected) : ''
  );
  const [holdout, setHoldout] = useState(result?.cases[1]?.request ?? '');
  const [holdoutExpected, setHoldoutExpected] = useState(
    result?.cases[1] ? JSON.stringify(result.cases[1].expected) : ''
  );
  const [taskFixture, setTaskFixture] = useState('');
  const [holdoutFixture, setHoldoutFixture] = useState('');
  const hasSavedTaskFixture = Boolean(result?.cases[0]?.terminal_fixture);
  const hasSavedHoldoutFixture = Boolean(result?.cases[1]?.terminal_fixture);
  const [error, setError] = useState('');
  const evaluation = useMutation({
    mutationFn: (sample: SkillEvaluationRequest) => personasApi.evaluateSkill(runId, sample),
    onSuccess: onEvaluated,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      const matchingFiles = parseFixture(taskFixture);
      const holdoutFiles = parseFixture(holdoutFixture);
      if ((hasSavedTaskFixture && !matchingFiles) || (hasSavedHoldoutFixture && !holdoutFiles)) {
        throw new Error('Enter the synthetic files again to rerun the terminal comparison.');
      }
      evaluation.mutate({
        title,
        triggers: triggers.split(',').map((phrase) => phrase.trim()).filter(Boolean),
        task: { request: task, expected: parseExpected(taskExpected), fixture: matchingFiles },
        holdout: { request: holdout, expected: parseExpected(holdoutExpected), fixture: holdoutFiles },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the evaluation inputs.');
    }
  }

  return (
    <section className="mt-4 space-y-4 border-t border-border pt-4" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="font-medium">Skill evaluation</h3>
      {!approved ? (
        <form className="space-y-3" onSubmit={submit}>
          <p className="text-sm text-muted-foreground">
            Use synthetic requests and ask for named JSON fields. The matching request uses a
            trigger phrase. The holdout checks a separate task without a trigger.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Procedure title
              <Input required value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Trigger phrases
              <Input required placeholder="inventory handoff" value={triggers}
                onChange={(event) => setTriggers(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Matching request
              <Textarea required rows={3} value={task} onChange={(event) => setTask(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Expected matching JSON
              <Textarea required rows={3} value={taskExpected}
                onChange={(event) => setTaskExpected(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Holdout request
              <Textarea required rows={3} value={holdout}
                onChange={(event) => setHoldout(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              Expected holdout JSON
              <Textarea required rows={3} value={holdoutExpected}
                onChange={(event) => setHoldoutExpected(event.target.value)} />
            </label>
          </div>
          <details open={hasSavedTaskFixture || hasSavedHoldoutFixture || undefined} className="text-sm">
            <summary className="cursor-pointer">Terminal fixtures (optional)</summary>
            <p className="my-2 text-muted-foreground">
              Use small synthetic text files. Both arms can read those files in a temporary terminal workspace.
              A passing answer must read the required file. Re-enter the file contents when rerunning after reload.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                Matching terminal fixture
                <Textarea rows={4} value={taskFixture} onChange={(event) => setTaskFixture(event.target.value)}
                  placeholder={'{"required_file":"counts.csv","files":{"counts.csv":"name,count\\nA,3"}}'} />
              </label>
              <label className="grid gap-1">
                Holdout terminal fixture
                <Textarea rows={4} value={holdoutFixture} onChange={(event) => setHoldoutFixture(event.target.value)}
                  placeholder={'{"required_file":"note.txt","files":{"note.txt":"Room 5"}}'} />
              </label>
            </div>
          </details>
          <Button type="submit" disabled={evaluation.isPending}>
            {evaluation.isPending ? 'Evaluating with Ollama…' : 'Run skill evaluation'}
          </Button>
          {error || evaluation.error ? (
            <p role="alert" className="text-sm text-destructive">
              {error || evaluation.error?.message}
            </p>
          ) : null}
        </form>
      ) : null}
      {result ? (
        <div className="space-y-2 text-sm" aria-live="polite">
          <p className="font-medium">
            {result.status === 'failed'
              ? 'Evaluation failed'
              : result.task_outcome === 'improved' ? 'Evaluation passed · candidate improved' : 'Evaluation passed · baseline matched'}
          </p>
          {result.cases.map(({ case: kind, expected, baseline, candidate, terminal_fixture: fixture }) => (
            <div key={kind} className="space-y-1 rounded-md border border-border p-2">
              <p className="font-medium">{kind === 'task' ? 'Matching request' : 'Holdout'}</p>
              <p className="break-words">Expected {JSON.stringify(expected)}</p>
              {fixture ? <p className="break-words">Required terminal read <code>{fixture.required_file}</code></p> : null}
              <EvaluationAnswer label="Baseline" answer={baseline} />
              <EvaluationAnswer label="Candidate" answer={candidate} />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
