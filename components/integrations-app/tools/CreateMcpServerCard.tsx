import { useState } from 'react';
import { toast } from 'sonner';
import { Plus, PlugZap, Wrench } from 'lucide-react';
import { mcpServersApi } from '@/lib/api/backend/mcpServers';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import {
  FormSection,
  FormFieldGroup,
  FormField,
  FieldFeedback,
} from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { csvToList } from '../connectors/format';
import { Button } from '../../library/shadcn/button';
import { DialogClose } from '../../library/shadcn/dialog';
import { Input } from '../../library/shadcn/input';

const MCP_TRANSPORT_TYPES = ['stdio', 'http', 'sse'] as const;

export function CreateMcpServerCard({ onCreated }: { onCreated: () => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [transport, setTransport] = useState<(typeof MCP_TRANSPORT_TYPES)[number]>('stdio');
  const [command, setCommand] = useState('');
  const [args, setArgs] = useState('');
  const [url, setUrl] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [touched, setTouched] = useState<Set<'name' | 'command'>>(new Set());
  const formIsDirty = Boolean(name || transport !== 'stdio' || command || args || url || enabled);

  const reset = () => {
    setName('');
    setTransport('stdio');
    setCommand('');
    setArgs('');
    setUrl('');
    setEnabled(false);
    setError(null);
    setTouched(new Set());
  };

  const markTouched = (field: 'name' | 'command') =>
    setTouched((current) => new Set(current).add(field));
  const nameError = touched.has('name') && !name.trim() ? 'Enter a server name.' : null;
  const commandError =
    touched.has('command') && !command.trim()
      ? 'Enter the command used to start this MCP server.'
      : null;

  const handleCreate = async () => {
    setError(null);
    setIsPending(true);
    try {
      const createdServer = await mcpServersApi.createMcpServer({
        name: name.trim(),
        transport,
        command: command.trim(),
        args: csvToList(args),
        url: url.trim() || null,
        enabled,
      });
      if (enabled) {
        try {
          await mcpServersApi.discover(createdServer.id);
        } catch (discoverError) {
          await onCreated();
          toast.error(
            `MCP server created, but discovery failed: ${
              discoverError instanceof Error ? discoverError.message : 'Unknown discovery error.'
            }`,
            { position: 'top-right' }
          );
          reset();
          setIsOpen(false);
          return;
        }
      }
      await onCreated();
      toast.success(enabled ? 'MCP server created and discovered.' : 'MCP server created.', {
        position: 'top-right',
      });
      reset();
      setIsOpen(false);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to create MCP server.');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setIsOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        New MCP server
      </Button>
      <AppDialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open && !isPending) {
            reset();
          }
        }}
        dirty={formIsDirty}
        busy={isPending}
        onDiscard={reset}
        size="md"
        icon={<PlugZap className="size-4" aria-hidden="true" />}
        title="New MCP server"
        description="Create a backend MCP server definition for tool discovery and runtime use."
        bodyClassName="flex flex-col gap-3"
        footer={
          <>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="brand"
              disabled={isPending || !name.trim() || !command.trim()}
              onClick={handleCreate}
            >
              {isPending ? 'Creating...' : 'Create MCP server'}
            </Button>
          </>
        }
      >
        <FormSection
          title="Connection"
          description="Choose a recognizable name and the transport used by the server."
          icon={<PlugZap className="size-4" aria-hidden="true" />}
        >
          <FormFieldGroup columns={2}>
            <FormField label="Name" htmlFor="new-mcp-name" error={nameError} required>
              <Input
                id="new-mcp-name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => markTouched('name')}
                aria-invalid={Boolean(nameError)}
                aria-describedby="new-mcp-name-feedback"
                disabled={isPending}
              />
            </FormField>
            <FormField label="Transport" htmlFor="new-mcp-transport" required>
              <NativeSelect
                id="new-mcp-transport"
                value={transport}
                onChange={(event) =>
                  setTransport(event.target.value as (typeof MCP_TRANSPORT_TYPES)[number])
                }
                disabled={isPending}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                {MCP_TRANSPORT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </FormFieldGroup>
        </FormSection>

        <FormSection
          title="Runtime command"
          description="Enter the executable and any arguments Open Agency should pass when starting it."
          icon={<Wrench className="size-4" aria-hidden="true" />}
        >
          <FormFieldGroup columns={2}>
            <FormField label="Command" htmlFor="new-mcp-command" error={commandError} required>
              <Input
                id="new-mcp-command"
                required
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                onBlur={() => markTouched('command')}
                aria-invalid={Boolean(commandError)}
                aria-describedby="new-mcp-command-feedback"
                disabled={isPending}
              />
            </FormField>
            <FormField
              label="Arguments"
              htmlFor="new-mcp-args"
              description="Comma-separated arguments passed in order."
              optional
            >
              <Input
                id="new-mcp-args"
                value={args}
                onChange={(event) => setArgs(event.target.value)}
                disabled={isPending}
                placeholder="--flag, value"
                aria-describedby="new-mcp-args-feedback"
              />
            </FormField>
          </FormFieldGroup>
        </FormSection>

        <FormSection
          title="Network and activation"
          description="Only configure a URL for HTTP or SSE transports. Enable discovery when the server is ready."
          advanced
          advancedLabel="Show optional settings"
          contentClassName="flex flex-col gap-4"
        >
          <FormField label="URL" htmlFor="new-mcp-url" optional>
            <Input
              id="new-mcp-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              disabled={isPending}
            />
          </FormField>
          <label className="flex items-start gap-3 rounded-lg border border-(--agency-shell-border) bg-(--agency-row-hover) p-3 text-sm text-(--agency-shell-text)">
            <Input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              disabled={isPending}
              className="mt-0.5"
            />
            <span>
              <span className="block font-medium">Enabled after creation</span>
              <span className="mt-0.5 block text-xs leading-5 text-(--agency-shell-muted)">
                Open Agency will immediately discover the server&apos;s tools after saving.
              </span>
            </span>
          </label>
        </FormSection>
        <FieldFeedback error={error} />
      </AppDialog>
    </>
  );
}
