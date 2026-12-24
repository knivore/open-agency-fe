import type { ExecutionEventRecord } from '@/types/runtime';

// The execution API writes one JSON data line per named SSE event. A network
// chunk may split a multibyte name or contain several complete events.
export async function readExecutionFeed(
  response: Response,
  receive: (event: ExecutionEventRecord) => void
) {
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get('content-type')?.includes('text/event-stream')
  ) {
    throw new Error('Execution stream unavailable');
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (pending + value).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('data:')) receive(JSON.parse(line.slice(5)));
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
