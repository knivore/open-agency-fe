import { describe, expect, it } from 'vitest';
import { preferredWorkflowRuntimeAdapterId } from '@/lib/workflows/runtimeAdapterSelection';

describe('preferredWorkflowRuntimeAdapterId', () => {
  it.each([
    { allowed: ['crewai', 'native'], preferred: 'native' },
    { allowed: ['crewai'], preferred: 'crewai' },
    { allowed: ['adapter-a'], preferred: 'adapter-a' },
  ])(
    'selects $preferred from $allowed with a crewai default',
    ({ allowed, preferred }) => {
      expect(preferredWorkflowRuntimeAdapterId(allowed, 'crewai')).toBe(
        preferred
      );
    }
  );
});