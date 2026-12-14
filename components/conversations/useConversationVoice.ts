'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {conversationsApi} from '@/lib/api/backend/conversations';
import {isApiError} from '@/lib/api/errors';
import type {ConversationVoiceProgress} from '@/types/conversations';
import {liveVoicePcm, liveVoiceRecording} from './liveVoiceRecording';
import {streamPcmSpeech} from './streamPcmSpeech';
import {localWake, type WakeTrainingUpdate} from './wake/localWake';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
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

function playWakeCue(context: AudioContext) {
  const start = context.currentTime;
  const end = start + 0.06;
  const tone = context.createOscillator();
  const gain = context.createGain();
  tone.frequency.value = 700;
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
  | {type: 'speech-started'}
  | {type: 'utterance-too-long'}
  | {type: 'preview' | 'utterance'; audio: Int16Array; sampleRate: number};

export function useConversationVoice(microphoneId = '', spokenReplies = true) {
  const [mic, setMic] = useState<'idle' | 'opening' | 'recording'>('idle');
  const [live, setLive] = useState<'off' | 'opening' | 'standby' | 'listening' | 'speaking'>('off');
  const [transcriptPreview, setTranscriptPreview] = useState<string | null>(null);
  const [playback, setPlayback] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [muted, setMuted] = useState(false);
  const audibleWake = useRef(spokenReplies && !muted);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const captureToken = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const sources = useRef(new Set<AudioBufferSourceNode>());
  const speechRequest = useRef<AbortController | null>(null);
  const liveSession = useRef<{
    close: () => void;
    playback: (active: boolean) => void;
    wake: (manual?: boolean) => void;
    startTraining: (update: (status: WakeTrainingUpdate) => void) => void;
    cancelTraining: () => void;
  } | null>(null);
  const [wakeTest, setWakeTest] = useState<'idle' | 'listening' | 'heard' | 'missed'>('idle');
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

  const releaseCapture = useCallback(() => {
    captureToken.current += 1;
    const current = recorder.current;
    recorder.current = null;
    if (current) {
      if (current.state !== 'inactive') current.stop();
      releaseMicrophone(current.stream);
    }
  }, []);

  const clearSpeechSources = useCallback(() => {
    for (const source of sources.current) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    sources.current.clear();
  }, []);

  const releasePlayback = useCallback(() => {
    speechRequest.current?.abort();
    speechRequest.current = null;
    clearSpeechSources();
  }, [clearSpeechSources]);

  useEffect(() => () => {
    endLiveSession();
    releaseCapture();
    releasePlayback();
    void audioContext.current?.close().catch(() => {});
    audioContext.current = null;
  }, [endLiveSession, releaseCapture, releasePlayback]);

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

  const clearVoiceErrors = useCallback(() => {
    setCaptureError(null);
    setPlaybackError(null);
  }, []);

  const cancelVoice = useCallback(() => {
    endLiveSession();
    releaseCapture();
    stopPlayback();
    setMic('idle');
    setLive('off');
    setTranscriptPreview(null);
    clearVoiceErrors();
  }, [clearVoiceErrors, endLiveSession, releaseCapture, stopPlayback]);

  async function toggleLive(onLiveRecording: (file: File) => void, conversationId?: string,
                            options?: {wakeName?: string; pronunciation?: string; learnedWake?: string; seconds: number; interrupt: boolean}) {
    if (liveSession.current) {
      endLiveSession();
      stopPlayback();
      setLive('off');
      setTranscriptPreview(null);
      setCaptureError(null);
      return;
    }
    if (mic !== 'idle') return;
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
    let standby = Boolean(options?.wakeName);
    let stream: MediaStream | undefined;
    let capture: AudioWorkletNode | undefined;
    let previewRequest: AbortController | null = null;
    let previewAvailable = true;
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
        meters.current.wakeLevel = undefined;
        capture.port.postMessage({type: 'wake', manual});
        setLive('listening');
        if (audibleWake.current && context?.state === 'running') playWakeCue(context);
      },
      playback(active: boolean) {
        if (options) capture?.port.postMessage({type: 'playback', active, interrupt: options.interrupt});
      },
      close() {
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
          if (options) void conversationsApi.prepareLiveVoice(conversationId).catch(() => {});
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
          setCaptureError('Select Enable voice to resume audio in this browser.');
        }
      }, 4000);
      void resumed.then(() => clearTimeout(resumeTimeout), () => clearTimeout(resumeTimeout));
      if (options?.wakeName) {
        detector = localWake(options.wakeName, session.wake, failWake, options.pronunciation, options.learnedWake);
      }
      await Promise.all([microphone, resumed, context.audioWorklet.addModule('/agency/voice-capture.js').catch(() => {
        throw new Error('Audio processor unavailable');
      }),
        detector?.started.catch(failWake)]);
      if (liveSession.current !== session || !stream) return;
      capture = new AudioWorkletNode(context, 'agency-voice-capture', {
        channelCount: 1, channelCountMode: 'explicit', numberOfOutputs: 0,
        processorOptions: {wakeSeconds: standby ? options?.seconds : 0},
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
          detector?.reset();
          clearPreview();
          setLive('standby');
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
          if (!previewAvailable || previewRequest || data.sampleRate !== 16000) return;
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
          stopPlayback();
          setCaptureError(null);
          setLive('speaking');
          return;
        }
        setLive('listening');
        if (data.type === 'utterance-too-long') {
          setCaptureError('That live request was too long. Pause, then try a shorter request, or end live voice and record it.');
          return;
        }
        onLiveRecording(liveVoiceRecording(data.audio, data.sampleRate));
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

  function discardRecording() {
    releaseCapture();
    setMic('idle');
  }

  async function toggleRecording(onRecording: (file: File) => void) {
    if (recorder.current) {
      if (recorder.current.state === 'recording') recorder.current.stop();
      return;
    }
    if (mic === 'opening') return;

    stopPlayback();
    preparePlayback();
    clearVoiceErrors();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setCaptureError('Microphone recording needs browser support and a secure connection. You can attach audio or type instead.');
      return;
    }
    setMic('opening');
    const token = ++captureToken.current;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: microphoneId ? {deviceId: {exact: microphoneId}} : true});
      if (captureToken.current !== token) {
        releaseMicrophone(stream);
        return;
      }
      const current = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      let totalBytes = 0;
      recorder.current = current;
      const trackEnded = () => {
        if (recorder.current !== current) return;
        // Do not submit an unfinished command when the device disappears.
        releaseCapture();
        setMic('idle');
        setCaptureError(MIC_DISCONNECTED);
      };
      stream.getTracks().forEach((track) => track.addEventListener('ended', trackEnded, {once: true}));
      current.ondataavailable = (event) => {
        if (recorder.current !== current || !event.data.size) return;
        totalBytes += event.data.size;
        if (totalBytes > MAX_AUDIO_BYTES) {
          releaseCapture();
          setMic('idle');
          setCaptureError('This recording exceeded 10 MiB. Record a shorter message.');
          return;
        }
        chunks.push(event.data);
      };
      current.onerror = () => {
        if (recorder.current !== current) return;
        releaseCapture();
        setMic('idle');
        setCaptureError('Recording ended unexpectedly. Try recording again or type your message.');
      };
      current.onstop = () => {
        if (recorder.current !== current) return;
        const disconnected = current.stream.getAudioTracks().every((track) => track.readyState === 'ended');
        recorder.current = null;
        releaseMicrophone(current.stream);
        setMic('idle');
        if (disconnected) {
          setCaptureError(MIC_DISCONNECTED);
          return;
        }
        if (!chunks.length) {
          setCaptureError('No audio was captured. Try recording again or type your message.');
          return;
        }
        const extension = current.mimeType.includes('mp4') ? 'm4a'
          : current.mimeType.includes('ogg') ? 'ogg'
          : current.mimeType.includes('wav') ? 'wav' : 'webm';
        onRecording(new File(chunks, `recording.${extension}`, {type: current.mimeType}));
      };
      current.start(1000);
      setMic('recording');
    } catch (error) {
      if (stream) releaseMicrophone(stream);
      if (captureToken.current !== token) return;
      recorder.current = null;
      setMic('idle');
      setCaptureError(error instanceof DOMException && error.name === 'NotAllowedError'
        ? MIC_DENIED : 'Could not open the microphone. Check your input device, attach audio, or type your message.');
    }
  }

  const play = useCallback(async (conversationId: string, messageId: string, mode?: ConversationVoiceProgress | 'spell') => {
    const progress = mode && mode !== 'spell';
    releasePlayback();
    if (!progress) setPlaybackError(null);
    const request = new AbortController();
    speechRequest.current = request;
    setPlayback('loading');
    try {
      const context = audioContext.current;
      if (!context || context.state !== 'running') {
        setPlayback('idle');
        if (!progress) setPlaybackError('Select Play reply to enable sound in this browser.');
        return;
      }
      let response = mode
        ? await conversationsApi.getMessageSpeech(conversationId, messageId, request.signal, mode)
        : await conversationsApi.getMessageSpeech(conversationId, messageId, request.signal);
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
          if (sources.current.delete(node) && !sources.current.size && !speechRequest.current) {
            setPlayback('idle');
          }
        };
        node.start(start);
        if (!sources.current.size) setPlayback('playing');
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
        if (!sources.current.size) setPlayback('idle');
      }
    }
  }, [clearSpeechSources, releasePlayback]);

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

  return {mic, live, meters, listenNow: () => liveSession.current?.wake(true), wakeTest, startWakeTest, cancelWakeTest,
    wakeTraining, startWakeTraining, cancelWakeTraining,
    transcriptPreview, toggleLive, playback, muted, captureError, playbackError, toggleRecording, cancelVoice,
    discardRecording, clearVoiceErrors, preparePlayback, play, playOnClick, stopPlayback, toggleMute};
}
