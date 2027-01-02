/* global AudioWorkletProcessor, registerProcessor, sampleRate */

const PAUSE_FRAMES = 18;
// Frames are 40 ms. A longer question often includes a sentence break before its
// final instruction. Short answers and interruptions still use the quick cutoff.
const LONG_SPEECH_FRAMES = 28;
const SENTENCE_PAUSE_FRAMES = 28;
const PREPARE_AFTER_FRAMES = 4;
const MAX_TURN_FRAMES = 1125;
const PREVIEW_FRAMES = 75;

class AgencyVoiceCapture extends AudioWorkletProcessor {
  // Keep audio in the worklet until the user pauses. A rolling buffer retains
  // the start of a word while we wait for enough energy to identify speech.
  constructor(options) {
    super();
    this.frame = new Float32Array(Math.round(sampleRate * 0.04));
    this.offset = 0;
    this.preRoll = [];
    this.frames = null;
    this.discarding = false;
    this.loud = 0;
    this.quiet = 0;
    this.noise = 0.0015;
    this.timeout = options?.processorOptions?.wakeSeconds * 25 || 0;
    this.standby = Boolean(this.timeout);
    this.port.onmessage = ({data}) => {
      if (data.type === 'standby' && this.timeout) {
        this.enterStandby();
      } else if (data.type === 'wake' && this.standby) {
        this.standby = false;
        this.remaining = this.timeout;
        // Retain only the end of the detection latency, so a question can
        // follow the name immediately. A name alone never starts a turn.
        // A manual wake has no detector latency. Discard even the partial
        // frame so it cannot include speech from before the button press.
        this.preRoll = data.manual ? [] : this.preRoll.slice(-5);
        if (data.manual) this.offset = 0;
      } else if (data.type === 'playback') {
        this.playing = data.active;
        // Standby still feeds only the on-device wake detector. During an
        // active conversation the host screens overlap before submitting it.
        this.blockInput = data.active && !data.interrupt;
        if (!this.standby) this.remaining = this.timeout;
      }
    };
  }

  enterStandby() {
    // A spoken command may arrive while a second sentence is already in the buffer.
    this.standby = true;
    this.frames = null;
    this.discarding = false;
    this.duringPlayback = false;
    this.loud = this.quiet = this.offset = 0;
    this.preRoll = [];
    this.port.postMessage({type: 'standby'});
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      // WebView gain and resampling can push peaks outside normalized PCM.
      // One out-of-range sample rejects the entire frame in the wake engine.
      this.frame[this.offset++] = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0;
      if (this.offset === this.frame.length) {
        this.receiveFrame(this.frame);
        this.frame = new Float32Array(this.frame.length);
        this.offset = 0;
      }
    }
    return true;
  }

  receiveFrame(frame) {
    if (this.blockInput) return;
    // Fail closed before speech segmentation. No partial transcript, queued
    // recording or speech-start event may be emitted from the standby state.
    if (this.timeout && !this.standby && !this.playing && !this.frames && --this.remaining <= 0) {
      this.enterStandby();
    }
    let power = 0;
    for (const sample of frame) power += sample * sample;
    const level = Math.sqrt(power / frame.length);
    // Learn the room floor before activation. A fixed threshold misses
    // quiet laptop microphones and can mistake a steady fan for speech.
    const loud = level > Math.max(0.0035, this.noise * 2.2);
    if (this.standby) {
      this.noise = Math.max(0.001, this.noise + 0.03 * (Math.min(level, this.noise * 1.5) - this.noise));
      this.preRoll.push(frame);
      if (this.preRoll.length > 5) this.preRoll.shift();
      this.port.postMessage({type: 'wake-audio', frame, level});
      return;
    }

    if (!this.frames && !this.discarding) {
      this.preRoll.push(frame);
      if (this.preRoll.length > 8) this.preRoll.shift();
      this.loud = loud ? this.loud + 1 : 0;
      // Playback may end during the three frames needed to confirm speech.
      // Retain the overlap only for this uninterrupted run of loud frames.
      this.duringPlayback = loud && (this.playing || (this.loud > 1 && this.duringPlayback));
      if (!loud) this.noise = this.noise * 0.98 + level * 0.02;
      if (this.loud >= 3) {
        this.frames = this.preRoll;
        this.voicedFrames = this.loud;
        this.preRoll = [];
        this.quiet = 0;
        this.port.postMessage({type: 'speech-started', duringPlayback: this.duringPlayback});
      }
      return;
    }

    this.quiet = loud ? 0 : this.quiet + 1;
    if (this.discarding) {
      this.discarding = this.quiet < PAUSE_FRAMES;
      return;
    }
    this.frames.push(frame);
    // Silence and pre-roll are not evidence that the speaker is making a long request.
    if (loud) this.voicedFrames++;
    const longerRequest = !this.duringPlayback && this.voicedFrames >= LONG_SPEECH_FRAMES;
    if (this.quiet < (longerRequest ? SENTENCE_PAUSE_FRAMES : PAUSE_FRAMES)) {
      if (this.frames.length < MAX_TURN_FRAMES) {
        // Preview the utterance in place. Keep early updates frequent and reduce
        // repeated decoding as the retained audio grows.
        const interval = this.frames.length <= PREVIEW_FRAMES * 4 ? PREVIEW_FRAMES : PREVIEW_FRAMES * 2;
        if (longerRequest && this.quiet === PREPARE_AFTER_FRAMES &&
            frame.every(sample => Math.abs(sample) * 32767 < 1)) {
          // Predict only digital silence. The final upload always uses the untouched
          // microphone frames, including a quiet ending or a resumed sentence.
          this.emitAudio('preview', this.frames, SENTENCE_PAUSE_FRAMES - this.quiet);
        } else if (!this.quiet && this.frames.length % interval === 0) {
          this.emitAudio('preview', this.frames);
        }
        return;
      }
      // A cutoff is not an end of speech. Ignore the remainder too, until a
      // pause separates it from the next request.
      this.frames = null;
      this.loud = 0;
      this.discarding = true;
      this.port.postMessage({type: 'utterance-too-long'});
      return;
    }
    const frames = this.frames;
    this.frames = null;
    this.remaining = this.timeout;
    this.loud = 0;
    this.emitAudio('utterance', frames);
  }

  emitAudio(type, frames, padding = 0) {
    const audio = new Int16Array((frames.length + padding) * frames[0].length);
    let index = 0;
    for (const part of frames) {
      for (const sample of part) audio[index++] = Math.max(-1, Math.min(1, sample)) * 32767;
    }
    this.port.postMessage({type, audio, sampleRate, prepare: padding > 0}, [audio.buffer]);
  }
}

registerProcessor('agency-voice-capture', AgencyVoiceCapture);
