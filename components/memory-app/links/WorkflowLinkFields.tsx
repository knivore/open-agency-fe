import { useId } from 'react';
import type { WorkflowLinkSelection } from './useWorkflowMemoryLinks';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';

export function WorkflowLinkFields({ link }: { link: WorkflowLinkSelection }) {
  const {
    workflows,
    selectedWorkflow,
    selectedWorkflowId,
    selectedTargetValue,
    setSelectedTargetValue,
    selectWorkflow,
    targetOptions,
  } = link;
  const prefix = useId();
  return (
    <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2">
      <FormField label="Link target workflow" htmlFor={prefix + '-workflow'}>
        <NativeSelect
          id={prefix + '-workflow'}
          value={selectedWorkflowId}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          onChange={(event) => selectWorkflow(event.target.value)}
        >
          <option value="">Select workflow</option>
          {workflows.map((workflow) => (
            <option key={workflow.id} value={workflow.id}>
              {workflow.name ? `${workflow.name} (${workflow.id})` : workflow.id}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Link target" htmlFor={prefix + '-target'}>
        <NativeSelect
          id={prefix + '-target'}
          value={selectedTargetValue}
          disabled={!selectedWorkflow}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          onChange={(event) => setSelectedTargetValue(event.target.value)}
        >
          {targetOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
    </FormFieldGroup>
  );
}
