'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {conversationsApi} from '@/lib/api/backend/conversations';
import {isApiError} from '@/lib/api/errors';
import type {ConversationSpeechMode} from '@/types/conversations';
import type {PlayingMessage} from './voiceSpeaker';
import type {LiveRecording, LiveReview} from './chat/voiceUploads';
import {liveVoicePcm, liveVoiceRecording} from './liveVoiceRecording';
import {streamPcmSpeech} from './streamPcmSpeech';
import {localWake, type WakeTrainingUpdate} from './wake/localWake';

const MIC_DENIED = 'Microphone access was denied. Enable it for this site or type your message.';
const MIC_DISCONNECTED = 'The microphone disconnected. Try again or continue in chat.';

function microphoneError(error: unknown) {
  switch (error instanceof Error || error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return MIC_DENIED;
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Microphone unavailable. Connect it or choose another microphone in Voice options.';
    case 'NotReadableError':
    case 'AbortError':
      return 'The microphone could not open. Close other audio apps or select a different microphone and retry.';
    default:
      return 'Could not start audio capture. Reload Assistant and check microphone access.';
  }
}

function releaseMicrophone(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop());
}

function playWakeCue(context: AudioContext, frequency = 700) {
  const start = context.currentTime;
  const end = start + 0.06;
  const tone = context.createOscillator();
  const gain = context.createGain();
  tone.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.09, start + 0.008);
  gain.gain.linearRampToValueAtTime(0, end);
  tone.connect(gain).connect(context.destination);
  tone.onended = () => { tone.disconnect(); gain.disconnect(); };
  tone.start(start);
  tone.stop(end);
}

type CaptureEvent =
  | {type: 'wake-audio'; frame: Float32Array; level: number}
  | {type: 'standby'}
  | {type: 'speech-started'; duringPlayback?: boolean}
  | {type: 'utterance-too-long'}
  | {type: 'preview' | 'utterance'; audio: Int16Array; sampleRate: number; prepare?: boolean};

type VoiceContext = {conversationId: string; messageId: string; originId?: string; workflowApprovalId?: string; reviewId?: string};
const REVIEW_REPLY_MS = 20_000;

export function useConversationVoice(microphoneId = '', spokenReplies = true, working?: VoiceContext) {
  const [live, setLive] = useState<'off' | 'opening' | 'standby' | 'listening' | 'speaking'>('off');
  const [transcriptPreview, setTranscriptPreview] = useState<string | null>(null);
  // Keep identity and playback atomic through interruption, PCM fallback and replay.
  const [source, setPlayback] = useState<'idle' | 'loading' | PlayingMessage>('idle');
  const playing = typeof source === 'object' ? source : undefined;
  const playback = typeof source === 'object' ? 'playing' : source;
  const [muted, setMuted] = useState(false);
  const audibleWake = useRef(spokenReplies && !muted);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const sources = useRef(new Set<AudioBufferSourceNode>());
  const speechRequest = useRef<AbortController | null>(null);
  const continuation = useRef<{
    conversationId: string; messageId: string; originId: string;
    request: AbortController; response: Promise<Response | undefined>;
  } | null>(null);
  const output = useRef<VoiceContext | null>(null);
  const pending = useRef(working);
  const spokenReview = useRef<LiveReview | undefined>(undefined);
  useEffect(() => { pending.current = working; }, [working]);
  const liveSession = useRef<{
    close: () => void;
    playback: (active: boolean) => void;
    wake: (manual?: boolean) => void;
    standby: () => boolean;
    startTraining: (update: (status: WakeTrainingUpdate) => void) => void;
    cancelTraining: () => void;
  } | null>(null);
  const [wakeTest, setWakeTest] = useState<'idle' | 'listening' | 'heard' | 'missed'>('idle');
  // A transcript can arrive after the microphone has been disabled or the tab has changed.
  const canRespondToReview = useCallback((review: LiveReview) =>
    Boolean(liveSession.current) && audibleWake.current && !document.hidden && review.expiresAt > Date.now() &&
    pending.current?.reviewId === review.id && pending.current.messageId === review.originId, []);
  const wakeTestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [wakeTraining, setWakeTraining] = useState<WakeTrainingUpdate | 'timedOut' | null>(null);
  const wakeTrainingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearWakeTrainingTimer = useCallback(() => {
    if (wakeTrainingTimer.current !== null) clearTimeout(wakeTrainingTimer.current);
    wakeTrainingTimer.current = null;
  }, []);
  const cancelWakeTraining = useCallback(() => {
    clearWakeTrainingTimer();
    liveSession.current?.cancelTraining();
    setWakeTraining(null);
  }, [clearWakeTrainingTimer]);
  const clearWakeTestTimer = useCallback(() => {
    if (wakeTestTimer.current !== null) clearTimeout(wakeTestTimer.current);
    wakeTestTimer.current = null;
  }, []);
  const cancelWakeTest = useCallback(() => {
    clearWakeTestTimer();
    setWakeTest('idle');
  }, [clearWakeTestTimer]);
  const meters = useRef<{input?: AnalyserNode; output?: AnalyserNode; wakeLevel?: number}>({});
  useEffect(() => {
    liveSession.current?.playback(playback === 'playing');
  }, [playback]);
  useEffect(() => {
    audibleWake.current = spokenReplies && !muted;
  }, [spokenReplies, muted]);

  const endLiveSession = useCallback(() => {
    const current = liveSession.current;
    liveSession.current = null;
    current?.close();
    cancelWakeTest();
    cancelWakeTraining();
  }, [cancelWakeTest, cancelWakeTraining]);

  const clearSpeechSources = useCallback(() => {
    for (const source of sources.current) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    sources.current.clear();
  }, []);

  const releasePlayback = useCallback(() => {
    spokenReview.current = undefined;
    output.current = null;
    continuation.current?.request.abort();
    continuation.current = null;
    speechRequest.current?.abort();
    speechRequest.current = null;
    clearSpeechSources();
  }, [clearSpeechSources]);

  useEffect(() => () => {
    endLiveSession();
    releasePlayback();
    void audioContext.current?.close().catch(() => {});
    audioContext.current = null;
  }, [endLiveSession, releasePlayback]);

  function preparePlayback() {
    try {
      const context = audioContext.current?.state === 'closed'
        ? new AudioContext() : audioContext.current ?? new AudioContext();
      audioContext.current = context;
      // Resume from the mic, send, or play gesture so the later network reply can play.
      if (context.state !== 'running') void context.resume().catch(() => {});
    } catch {
      // A recording can still be sent and read as text if audio output is unavailable.
    }
  }

  const stopPlayback = useCallback(() => {
    releasePlayback();
    setPlayback('idle');
  }, [releasePlayback]);

  // A closed review should silence only its own cue, never a newer answer or replay.
  const stopClosedReview = useCallback((pendingIds: string[], reviewId?: string) => {
    const current = output.current;
    if ((current?.workflowApprovalId && !pendingIds.includes(current.workflowApprovalId)) ||
        (current?.reviewId && current.reviewId !== reviewId)) stopPlayback();
  }, [stopPlayback]);

  const clearVoiceErrors = useCallback(() => {
    setCaptureError(null);
    setPlaybackError(null);
  }, []);

  const cancelVoice = useCallback(() => {
    endLiveSession();
    stopPlayback();
    setLive('off');
    setTranscriptPreview(null);
    clearVoiceErrors();
  }, [clearVoiceErrors, endLiveSession, stopPlayback]);

  async function toggleLive(
    onLiveRecording: (recording: LiveRecording) => void,
    conversationId: string | undefined,
    options: {wakeName?: string; pronunciation?: string; learnedWake?: string; seconds: number; interrupt: boolean},
  ) {
    if (liveSession.current) {
      endLiveSession();
      stopPlayback();
      setLive('off');
      setTranscriptPreview(null);
      setCaptureError(null);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
      setCaptureError('Live voice needs a secure connection and browser audio support. You can type instead.');
      return;
    }

    stopPlayback();
    preparePlayback();
    clearVoiceErrors();
    setLive('opening');
    let context: AudioContext | undefined;
    let detector: ReturnType<typeof localWake> | undefined;
    let standby = Boolean(options.wakeName);
    let stream: MediaStream | undefined;
    let capture: AudioWorkletNode | undefined;
    let previewRequest: AbortController | null = null;
    let overlap: VoiceContext | null | undefined;
    let answering: LiveReview | undefined;
    let wakeTarget: VoiceContext | null | undefined;
    let screening: AbortController | null = null;
    let previewAvailable = true;
    let preparing = false;
    const abortPreview = () => {
      previewRequest?.abort();
      previewRequest = null;
    };
    const clearPreview = () => {
      abortPreview();
      setTranscriptPreview(null);
    };
    const session = {
      startTraining(update: (status: WakeTrainingUpdate) => void) {
        if (standby) detector?.startTraining(update);
      },
      cancelTraining() {
        detector?.cancelTraining();
      },
      standby() {
        if (!options.wakeName || !capture || liveSession.current !== session) return false;
        // Ignore pending uplink frames immediately, before the worklet acknowledges the gate.
        standby = true;
        screening?.abort();
        overlap = undefined;
        clearPreview();
        capture.port.postMessage({type: 'standby'});
        return true;
      },
      wake(manual = false) {
        if (!standby || !capture || liveSession.current !== session) return;
        if (!manual && wakeTestTimer.current !== null) {
          // Use the same detector as normal standby. A test hit never opens
          // the worklet's speech gate or sends audio to transcription.
          clearWakeTestTimer();
          setWakeTest('heard');
          return;
        }
        cancelWakeTest();
        cancelWakeTraining();
        standby = false;
        // The detector consumes the name locally. Keep the original context
        // even if the reply finishes before the first word of the question.
        wakeTarget = manual ? undefined
          : sources.current.size || speechRequest.current ? output.current : pending.current;
        meters.current.wakeLevel = undefined;
        capture.port.postMessage({type: 'wake', manual});
        setLive('listening');
        if (audibleWake.current && context?.state === 'running') playWakeCue(context);
      },
      playback(active: boolean) {
        capture?.port.postMessage({type: 'playback', active, interrupt: options.interrupt});
      },
      close() {
        screening?.abort();
        detector?.close();
        meters.current.wakeLevel = undefined;
        meters.current.input = undefined;
        abortPreview();
        if (capture) {
          capture.port.onmessage = null;
          capture.port.close();
          capture.disconnect();
        }
        if (stream) releaseMicrophone(stream);
        void context?.close().catch(() => {});
      },
    };
    liveSession.current = session;
    const failWake = (error: Error) => {
      if (liveSession.current !== session) return;
      endLiveSession();
      setLive('off');
      setTranscriptPreview(null);
      setCaptureError(error.message);
    };
    try {
      context = new AudioContext({sampleRate: 16000});
      const microphone = navigator.mediaDevices.getUserMedia({
        // Never fall back to an unexpected input if the chosen device disappears.
        audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true,
          ...(microphoneId && {deviceId: {exact: microphoneId}})},
      }).then((media) => {
        if (liveSession.current === session) {
          stream = media;
          void conversationsApi.prepareLiveVoice(conversationId).catch(() => {});
        } else releaseMicrophone(media);
        return media;
      });
      // Some browsers keep resume() pending indefinitely until a user gesture.
      // Don't leave a live microphone open behind a "Starting" label.
      const resumed = context.resume();
      const resumeTimeout = window.setTimeout(() => {
        if (liveSession.current === session && context?.state === 'suspended') {
          endLiveSession();
          setLive('off');
          setCaptureError('Select the microphone to resume voice in this browser.');
        }
      }, 4000);
      void resumed.then(() => clearTimeout(resumeTimeout), () => clearTimeout(resumeTimeout));
      if (options.wakeName) {
        detector = localWake(options.wakeName, session.wake, failWake, options.pronunciation, options.learnedWake);
      }
      await Promise.all([microphone, resumed, context.audioWorklet.addModule('/agency/voice-capture.js').catch(() => {
        throw new Error('Audio processor unavailable');
      }),
        detector?.started.catch(failWake)]);
      if (liveSession.current !== session || !stream) return;
      capture = new AudioWorkletNode(context, 'agency-voice-capture', {
        channelCount: 1, channelCountMode: 'explicit', numberOfOutputs: 0,
        processorOptions: {wakeSeconds: standby ? options.seconds : 0},
      });
      const failSession = () => {
        if (liveSession.current !== session) return;
        endLiveSession();
        setLive('off');
        setTranscriptPreview(null);
        setCaptureError(MIC_DISCONNECTED);
      };
      capture.onprocessorerror = failSession;
      stream.getTracks().forEach((track) => track.addEventListener('ended', failSession, {once: true}));
      capture.port.onmessage = ({data}: MessageEvent<CaptureEvent>) => {
        if (liveSession.current !== session) return;
        if (data.type === 'standby') {
          standby = true;
          wakeTarget = undefined;
          detector?.reset();
          clearPreview();
          setLive('standby');
          if (audibleWake.current && context?.state === 'running') playWakeCue(context, 420);
          return;
        }
        if (data.type === 'wake-audio') {
          if (standby) {
            meters.current.wakeLevel = data.level;
            detector?.feed(data.frame);
          }
          return;
        }
        // A stale worklet must never turn wake mode into open submission.
        if (standby) return;
        if (data.type === 'preview') {
          if (overlap !== undefined || answering || !previewAvailable || data.sampleRate !== 16000) return;
          if (data.prepare) {
            // This best-effort request never returns words or a decision. Let the
            // upload join an in-flight decode even after the visible preview clears.
            if (preparing) return;
            const audio = new Blob([liveVoicePcm(data.audio)], {type: 'application/octet-stream'});
            preparing = true;
            void conversationsApi.prepareLiveSpeech(audio).catch(() => {}).finally(() => {
              preparing = false;
            });
            return;
          }
          if (previewRequest || preparing) return;
          const request = new AbortController();
          previewRequest = request;
          const audio = new Blob([liveVoicePcm(data.audio)], {type: 'application/octet-stream'});
          void conversationsApi.previewLiveSpeech(audio, request.signal, conversationId).then((preview) => {
            if (previewRequest === request && preview?.text) setTranscriptPreview(preview.text);
          }).catch((error: unknown) => {
            if (previewRequest === request && isApiError(error) && [401, 403, 404, 503].includes(error.status)) {
              previewAvailable = false;
            }
          }).finally(() => {
            if (previewRequest === request) previewRequest = null;
          });
          return;
        }
        clearPreview();
        if (data.type === 'speech-started') {
          // Detecting speech alone says nothing about whom it is addressed to.
          // Remember the exact output even if playback ends before the pause.
          screening?.abort();
          // null marks speech from a playback that was manually dismissed
          // before the worklet confirmed it. Never submit that clip unfiltered.
          const playing = data.duringPlayback || sources.current.size || speechRequest.current;
          // Bind to speech start. An interruption, echo or queued recording cannot answer a later prompt.
          const review = spokenReview.current;
          answering = !playing && review && canRespondToReview(review) ? review : undefined;
          overlap = wakeTarget ?? (playing ? output.current : pending.current);
          if (overlap !== undefined) return;
          setCaptureError(null);
          setLive('speaking');
          return;
        }
        setLive('listening');
        // Consume the cue once, including a discarded or overlong utterance.
        const woke = Boolean(wakeTarget);
        wakeTarget = undefined;
        if (data.type === 'utterance-too-long') {
          if (overlap !== undefined) { overlap = undefined; return; }
          setCaptureError('That live request was too long. Pause, then try a shorter request, or end live voice and record it.');
          return;
        }
        // Encode only clips that pass screening or belong to an active review.
        const submitClip = (details: Omit<LiveRecording, 'file'> = {}) =>
          onLiveRecording({file: liveVoiceRecording(data.audio, data.sampleRate), ...details});
        const target = overlap;
        overlap = undefined;
        if (answering) {
          const review = answering;
          answering = undefined;
          if (review === spokenReview.current && canRespondToReview(review)) {
            spokenReview.current = undefined;
            submitClip({screenedTarget: review.originId, review});
          }
          return;
        }
        if (target === null) return;
        if (!target) {
          submitClip();
          return;
        }
        if (data.sampleRate !== 16000 || (!options.interrupt && target === output.current)) return;
        const request = new AbortController();
        screening = request;
        const audio = new Blob([liveVoicePcm(data.audio)], {type: 'application/octet-stream'});
        void conversationsApi.previewLiveSpeech(audio, request.signal, target.conversationId, target.messageId, woke)
          .then(result => {
            if (request.signal.aborted || liveSession.current !== session) return;
            const current = pending.current;
            // An automatic answer may replace its receipt while classification
            // is in flight. A replay or an unrelated turn must never inherit it.
            const origin = target.originId ?? target.messageId;
            const sameWork = current?.conversationId === target.conversationId && current.messageId === origin;
            const playing = output.current;
            const sameAnswer = playing?.conversationId === target.conversationId && playing.originId === origin;
            if (target !== playing && !sameAnswer && (!sameWork || sources.current.size || speechRequest.current)) return;
            if (result?.decision === 'quiet' || result?.decision === 'stop' || result?.decision === 'request') {
              stopPlayback();
              if (result.decision !== 'quiet') {
                submitClip({
                  screenedTarget: sameWork || result.decision === 'stop' ? origin : null,
                  // A verified Stop correction can also carry a single-use transcript.
                  recordingId: result.recording_id,
                });
              }
            }
          }).catch(() => {
            // A busy or unavailable preview must not submit ambient speech as a new turn.
          }).finally(() => { if (screening === request) screening = null; });
      };
      const source = context.createMediaStreamSource(stream);
      if (context.createAnalyser) {
        meters.current.input = context.createAnalyser();
        source.connect(meters.current.input);
      }
      source.connect(capture);
      setLive(standby ? 'standby' : 'listening');
    } catch (error) {
      if (liveSession.current !== session) return;
      endLiveSession();
      setLive('off');
      setCaptureError(error instanceof Error && error.message === 'Audio processor unavailable'
        ? 'Voice processing could not load. Check the connection and reload Assistant.'
        : microphoneError(error));
    }
  }

  const prepareContinuation = useCallback((conversationId: string, messageId: string, originId: string) => {
    // Only prefetch the checked remainder for the opening currently playing.
    // The response body stays unread until the last buffer has played.
    if (continuation.current || output.current?.conversationId !== conversationId ||
        output.current.messageId !== originId) return;
    const request = new AbortController();
    const response = conversationsApi.getMessageSpeech(conversationId, messageId, request.signal, 'continuation')
      .catch(() => undefined);
    continuation.current = {conversationId, messageId, originId, request, response};
  }, []);

  const play = useCallback(async (conversationId: string, messageId: string, mode?: ConversationSpeechMode,
                                  originId?: string, onComplete?: () => void) => {
    const reviewId = typeof mode === 'object' && 'reviewId' in mode ? mode.reviewId : undefined;
    const progress = mode && mode !== 'spell' && mode !== 'continuation' && !reviewId;
    const next = continuation.current;
    const ready = mode === 'continuation' && next?.conversationId === conversationId &&
      next.messageId === messageId && next.originId === originId ? next : null;
    if (ready) continuation.current = null;
    releasePlayback();
    output.current = {conversationId, messageId, originId: progress ? messageId : originId, reviewId,
      workflowApprovalId: typeof mode === 'object' && 'workflowApprovalId' in mode ? mode.workflowApprovalId : undefined};
    if (!progress) setPlaybackError(null);
    const request = ready?.request ?? new AbortController();
    speechRequest.current = request;
    setPlayback('loading');
    let scheduled = false;
    const finished = () => {
      setPlayback('idle');
      if (!scheduled || request.signal.aborted) return;
      onComplete?.();
      if (!reviewId || !originId || !liveSession.current) return;
      const review = {id:reviewId, messageId, originId, expiresAt:Date.now() + REVIEW_REPLY_MS};
      if (canRespondToReview(review)) {
        spokenReview.current = review;
        // A long operation can outlast the wake window. Reopen it for just this reply.
        liveSession.current.wake(true);
      }
    };
    try {
      const context = audioContext.current;
      if (!context || context.state !== 'running') {
        setPlayback('idle');
        if (!progress) setPlaybackError('Select Play reply to enable sound in this browser.');
        return;
      }
      const prepared = ready && await ready.response;
      if (request.signal.aborted) return;
      let response = prepared ?? (mode
        ? await conversationsApi.getMessageSpeech(conversationId, messageId, request.signal, mode)
        : await conversationsApi.getMessageSpeech(conversationId, messageId, request.signal));
      const schedule = (buffer: AudioBuffer, start = 0) => {
        if (request.signal.aborted) return;
        const node = context.createBufferSource();
        node.buffer = buffer;
        if (context.createAnalyser) {
          meters.current.output ??= context.createAnalyser();
          node.connect(meters.current.output);
        }
        node.connect(context.destination);
        node.onended = () => {
          node.disconnect();
          if (sources.current.delete(node) && !sources.current.size && !speechRequest.current) finished();
        };
        node.start(start);
        scheduled = true;
        if (!sources.current.size) setPlayback({conversationId, messageId, mode});
        sources.current.add(node);
      };
      if (response.headers.get('content-type')?.startsWith('audio/pcm')) {
        try {
          await streamPcmSpeech(response, context, request.signal, schedule);
          return;
        } catch {
          if (request.signal.aborted) return;
          clearSpeechSources();
          setPlayback('loading');
          response = await conversationsApi.getMessageSpeech(conversationId, messageId, request.signal, mode, 'file');
        }
      }
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      schedule(buffer);
    } catch (error) {
      if (request.signal.aborted) return;
      releasePlayback();
      setPlayback('idle');
      if (progress) return;
      setPlaybackError(isApiError(error) && error.status === 503
        ? 'Spoken playback is unavailable. You can read the reply or try playing it again.'
        : 'Could not play the reply. You can read it or try playing it again.');
    } finally {
      if (speechRequest.current === request) {
        speechRequest.current = null;
        if (!sources.current.size) finished();
      }
    }
  }, [clearSpeechSources, releasePlayback, canRespondToReview]);

  async function playOnClick(conversationId: string, messageId: string, mode?: 'spell') {
    preparePlayback();
    try {
      await audioContext.current?.resume();
    } catch {
      setPlaybackError('Could not enable sound in this browser. You can still read the reply.');
      return;
    }
    await play(conversationId, messageId, mode);
  }

  function toggleMute() {
    if (!muted) stopPlayback();
    setMuted(!muted);
  }

  function startWakeTest() {
    if (live !== 'standby' || !liveSession.current) return;
    clearWakeTestTimer();
    setWakeTest('listening');
    wakeTestTimer.current = setTimeout(() => {
      wakeTestTimer.current = null;
      setWakeTest('missed');
    }, 10000);
  }

  function startWakeTraining(onSave: (profile: string) => void) {
    const session = liveSession.current;
    if (live !== 'standby' || !session) return;
    cancelWakeTest();
    cancelWakeTraining();
    setWakeTraining({count: 0});
    wakeTrainingTimer.current = setTimeout(() => {
      cancelWakeTraining();
      setWakeTraining('timedOut');
    }, 30000);
    session.startTraining(update => {
      if (liveSession.current !== session || wakeTrainingTimer.current === null) return;
      if (update.profile) {
        clearWakeTrainingTimer();
        session.cancelTraining();
        setWakeTraining(null);
        onSave(update.profile);
        return;
      }
      setWakeTraining(update);
    });
  }

  return {live, meters, enterStandby: () => liveSession.current?.standby() ?? false, listenNow: () => liveSession.current?.wake(true), wakeTest, startWakeTest, cancelWakeTest,
    wakeTraining, startWakeTraining, cancelWakeTraining,
    transcriptPreview, toggleLive, playback, playing, muted, captureError, playbackError, cancelVoice,
    clearVoiceErrors, preparePlayback, play, prepareContinuation, playOnClick, stopPlayback, stopClosedReview, canRespondToReview, toggleMute};
}
