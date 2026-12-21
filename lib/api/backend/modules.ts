import { appApiClient } from '@/lib/api/clientInstances';
import { backendRoutes } from './routes';

export type ModuleRelease = {
  repository: string;
  commit: string | null;
  digest: string;
  manifest: {
    id: string;
    name: string;
    version: string;
    local_pack: boolean;
    wasm_sha256?: string | null;
    requires: Record<string, string>;
    tools: { name: string; description: string; source?: string | null }[];
  };
};
export type InstalledModule = ModuleRelease & {
  revision: string;
  grants: string[];
  enabled: boolean;
};
export type ModuleReview = ModuleRelease & { revision: string | null; missing?: string[] };
export type ModuleCatalog = {
  modules: InstalledModule[];
  local: ModuleRelease[];
  sources: string[];
  setup: { name: string; hint: string }[];
};

// Use the signed-in server proxy even when other APIs are configured for direct access.
// The browser never needs an additional automation key for this page.
const options = {
  baseUrl: '/api/agency',
  includeAuthToken: false,
  cache: 'no-store',
  timeoutMs: 45000,
} as const;
const paths = backendRoutes.modules;
export const modulesApi = {
  catalog: () => appApiClient.get<ModuleCatalog>(paths.catalog(), options),
  preview: (url: string, ref: string) =>
    appApiClient.post<ModuleReview>(paths.preview(), { url, ref }, options),
  install: (review: ModuleReview, grants: string[]) => {
    // Install the reviewed digest and immutable commit, never a mutable tag or branch.
    const body = { revision: review.revision, digest: review.digest, grants };
    if (review.manifest.local_pack)
      return appApiClient.post(paths.local(review.manifest.id), body, options);
    return appApiClient.post(
      paths.catalog(),
      { ...body, url: 'https://github.com/' + review.repository, commit: review.commit },
      options
    );
  },
  configure: (item: InstalledModule, enabled: boolean, grants: string[]) =>
    appApiClient.patch(
      paths.byId(item.manifest.id),
      { enabled, grants, revision: item.revision },
      options
    ),
  remove: (item: InstalledModule) =>
    appApiClient.delete(paths.byId(item.manifest.id), {
      ...options,
      query: { revision: item.revision },
    }),
};
