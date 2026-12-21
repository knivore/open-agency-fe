import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { modulesApi, type ModuleCatalog } from '@/lib/api/backend/modules';
import { ApiError } from '@/lib/api/errors';
import ModuleManagerWorkspace from './ModuleManagerWorkspace';

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'admin' } } }) }));
vi.mock('@/lib/api/backend/modules', () => ({
  modulesApi: {
    catalog: vi.fn(),
    preview: vi.fn(),
    install: vi.fn(),
    configure: vi.fn(),
    remove: vi.fn(),
  },
}));

const pack = {
  manifest: {
    name: 'Weather tools',
    version: '1.0.0',
    id: 'forecast',
    requires: {},
    local_pack: true,
    tools: [{ name: 'current', description: 'Read forecast' }],
  },
  repository: '@local/forecast',
  commit: null,
  digest: 'reviewed-digest',
};
const installed = { ...pack, revision: 'v1', enabled: true, grants: ['current'] };
const catalog: ModuleCatalog = { modules: [], local: [pack], sources: [], setup: [] };
const button = (name: string) => screen.getByRole('button', { name });
function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ModuleManagerWorkspace />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(modulesApi.catalog).mockResolvedValue(catalog);
});

it('requires explicit grants on local install and reloads the catalog', async () => {
  show();
  fireEvent.click(await screen.findByText('Review pack'));
  const tool = screen.getByRole('checkbox');
  expect(tool).not.toBeChecked();
  fireEvent.click(tool);
  fireEvent.click(button('Install module'));
  expect(modulesApi.install).toHaveBeenCalledWith({ ...pack, revision: null }, ['current']);
  await waitFor(() => expect(modulesApi.catalog).toHaveBeenCalledTimes(2));
});

it('separates grant edits, disabling, and confirmed removal', async () => {
  vi.mocked(modulesApi.catalog).mockResolvedValue({ ...catalog, modules: [installed] });
  show();
  fireEvent.click(await screen.findByText('Weather tools'));
  fireEvent.click(button('Disable'));
  expect(modulesApi.configure).toHaveBeenCalledWith(installed, false, ['current']);
  await waitFor(() => expect(button('Disable')).toBeEnabled());
  fireEvent.click(screen.getByRole('checkbox'));
  expect(button('Disable')).toBeDisabled();
  fireEvent.click(button('Save permissions'));
  expect(modulesApi.configure).toHaveBeenLastCalledWith(installed, true, []);
  await waitFor(() => expect(button('Remove')).toBeEnabled());
  fireEvent.click(button('Remove'));
  fireEvent.click(button('Cancel'));
  expect(modulesApi.remove).not.toHaveBeenCalled();
  fireEvent.click(button('Remove'));
  fireEvent.click(button('Remove module'));
  expect(modulesApi.remove).toHaveBeenCalledWith(installed);
  await screen.findByText('Weather tools removed.');
});

it('blocks GitHub installations with unresolved dependencies', async () => {
  vi.mocked(modulesApi.preview).mockResolvedValue({
    ...pack,
    manifest: { ...pack.manifest, local_pack: false },
    repository: 'demo/forecast',
    commit: 'a'.repeat(40),
    revision: null,
    missing: ['demo/source'],
  });
  show();
  fireEvent.change(await screen.findByPlaceholderText('https://github.com/owner/repository'), {
    target: { value: 'https://github.com/demo/forecast' },
  });
  fireEvent.click(button('Review module'));
  await screen.findByText(/Install or enable these dependencies/);
  expect(button('Install module')).toBeDisabled();
  expect(modulesApi.install).not.toHaveBeenCalled();
});

it('explains restricted access without prompting for another credential', async () => {
  vi.mocked(modulesApi.catalog).mockRejectedValue(new ApiError({ message: 'denied', status: 403 }));
  show();
  await screen.findByText('Administrator access required');
  expect(screen.queryByRole('textbox')).toBeNull();
});
