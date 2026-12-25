import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { Resident } from './activity';
import { organize, type Change, type Seating } from './organization';
import { workstations } from './stations';

export function useSeating(
  layout: ObservatoryLayoutDocument,
  assets: Map<string, ObservatoryAssetDefinition>,
  residents: Resident[],
  ready: boolean,
  account?: string,
  environment = 'published'
) {
  const client = useQueryClient();
  const world = layout.world.id;
  const publishedAt = layout.metadata?.publishedAt;
  const signature = JSON.stringify(residents);
  const queryKey = ['observatory', 'seating', account, environment, world, publishedAt, signature];
  const enabled = !!account && ready;
  const load = async (
    signal?: AbortSignal,
    change?: Change,
    revision?: string
  ): Promise<Seating> => {
    const response = await fetch(
      '/api/observatory/seating?environment=' + encodeURIComponent(environment),
      {
        method: 'POST',
        signal,
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-Observatory-User': encodeURIComponent(account ?? ''),
        },
        body: JSON.stringify({
          residents,
          world,
          publishedAt,
          change: change && { ...change, revision },
        }),
      }
    );
    if (!response.ok)
      throw Error(
        response.status === 409
          ? 'Seating changed. Check the current assignments and try again.'
          : 'Unable to save the seating plan.'
      );
    return response.json();
  };
  const query = useQuery({
    queryKey,
    enabled,
    queryFn: ({ signal }) => load(signal),
    // Keep the camera mounted during roster changes, but never reuse a plan
    // across users, worlds or published layouts.
    placeholderData: (previous, source) =>
      source && queryKey.slice(0, -1).every((part, index) => source.queryKey[index] === part)
        ? previous
        : undefined,
    retry: 1,
    refetchInterval: 60000,
  });
  const mutation = useMutation({
    mutationFn: (change: Change) => load(undefined, change, query.data?.revision),
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, data);
    },
    onError: () => void query.refetch(),
  });
  // A failed read must never write a fallback or empty roster over saved homes.
  const data = useMemo(() => {
    if (query.data) return query.data;
    if (query.isLoading) return { revision: '', stations: [], assignments: [] };
    const stations = workstations(layout, assets);
    return { revision: '', stations, assignments: organize(JSON.parse(signature), stations, []) };
  }, [query.data, query.isLoading, layout, assets, signature]);
  return {
    data,
    opening: query.isLoading,
    save: mutation.mutateAsync,
    saving: mutation.isPending,
    failed: query.isError,
    editable: enabled && query.isSuccess && !query.isPlaceholderData,
    retry: () => void query.refetch(),
  };
}
