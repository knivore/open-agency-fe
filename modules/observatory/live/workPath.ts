import { reviewPath } from '@/components/workspace/dashboard';
import type { Work } from './activity';

// Deep links leave evidence, permission checks and decisions in the owning workspace.
export function workPath(item?: Work) {
  if (item?.approval || item?.reviewId) return reviewPath(item.reviewId, item.runId);
  return item?.runId ? '/runs/' + encodeURIComponent(item.runId) : undefined;
}
