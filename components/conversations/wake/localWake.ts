// Keep worker ownership per microphone session. A late hit from a previous
// user, name, or conversation must never open a new session.
export type WakeTrainingUpdate = {count: number; retry?: boolean; profile?: string};

export function localWake(
  name: string, onWake: () => void, onFailure: (error: Error) => void, pronunciation?: string, learnedWake?: string,
) {
  const worker = new Worker('/agency/wake/agent-worker.js', { type: 'module' });
  let pending = 0;
  let closed = false;
  let ready = false;
  let sequence = 0;
  let training: { id: number; update: (status: WakeTrainingUpdate) => void } | undefined;
  let rejectStartup: (error: Error) => void;
  const started = new Promise<void>((resolve, reject) => {
    rejectStartup = reject;
    worker.onmessage = ({ data }) => {
      if (closed) return;
      if (data.type === 'ready') {
        clearTimeout(deadline);
        ready = true;
        resolve();
      } else if (data.type === 'idle' || data.type === 'wake') {
        pending--;
        if (data.type === 'wake' && !training) onWake();
      } else if (data.type === 'training') {
        if (training && training.id === data.id) training.update(data);
      } else fail(data.type === 'failed'
        ? 'Wake detection stopped while processing audio. Restart voice.'
        : 'Could not load the local wake model. Check the connection and agent name, then retry.');
    };
  });
  function fail(message: string) {
    if (closed) return;
    const error = new Error(message);
    if (ready) onFailure(error);
    else rejectStartup(error);
  }
  const deadline = setTimeout(() => fail('Wake model download timed out. Check Wi-Fi and retry.'), 30000);
  worker.onerror = () => fail('The local wake worker could not run. Reload Assistant and retry.');
  worker.postMessage({ type: 'configure', name, ...(pronunciation && { pronunciation }), ...(learnedWake && { learnedWake }) });
  return {
    started,
    feed(frame: Float32Array) {
      // Limit retained audio if the worker stalls or the tab is suspended.
      if (++pending > 25) return fail('Wake detection fell behind live audio. Close other apps and restart voice.');
      worker.postMessage(frame, [frame.buffer]);
    },
    reset() {
      worker.postMessage({ type: 'reset' });
    },
    startTraining(update: (status: WakeTrainingUpdate) => void) {
      if (closed || !ready) return;
      training = { id: ++sequence, update };
      worker.postMessage({ type: 'train', id: training.id });
    },
    cancelTraining() {
      if (!training) return;
      training = undefined;
      worker.postMessage({ type: 'cancel-training' });
    },
    close() {
      closed = true;
      clearTimeout(deadline);
      worker.terminate();
      if (!ready) rejectStartup(new Error('Stopped'));
    },
  };
}
