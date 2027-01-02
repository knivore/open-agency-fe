import { useEffect, useRef, type RefObject } from 'react';
import type { VoiceControlPhase } from './VoiceHome';
import { createVoiceActivity } from './voiceActivity';

export type VoiceMeters = RefObject<{
  input?: AnalyserNode;
  output?: AnalyserNode;
  wakeLevel?: number;
}>;

export function VoiceRing({
  phase,
  advanced,
  meters,
  signalSeed,
}: {
  phase: VoiceControlPhase;
  advanced: boolean;
  meters?: VoiceMeters;
  signalSeed?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current;
    if (!node || !window.ResizeObserver) return;
    const ctx = node.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let compact = false;
    let frame = 0;
    let last = 0;
    const bins = new Uint8Array(128);
    const levels = new Float32Array(96);
    const waveform = new Float32Array(2048);
    const measureInput = createVoiceActivity();
    const tau = Math.PI * 2;
    const speaking = phase === 'speaking';
    const member = signalSeed !== undefined;
    const monitor =
      !member &&
      (phase === 'standby' ||
        phase === 'listening' ||
        phase === 'hearing' ||
        phase === 'working');
    const still = phase === 'idle' || phase === 'standby';
    let reacting = false;
    let ink = '',
      wave = '',
      light = '';
    // Cache the contour paths at each size. Only the spectrum and pulse depend
    // on audio, so standby does not need to sample thousands of points per frame.
    let contours: Path2D[] = [];
    function makeContours() {
      const count = member ? 11 : compact ? 6 : 25;
      return Array.from({ length: count }, (_, index) => {
        const path = new Path2D();
        const blend = index / (count - 1);
        const steps = compact ? 90 : 275;
        for (let i = 0; i < steps; i++) {
          const a = (i * tau) / steps;
          const radius =
            184 +
            19 * blend +
            (still ? (member ? 0.68 : 0.33) : 1) *
              (21 * Math.sin((3 + ((signalSeed ?? 0) % 3)) * a + 1.45 * blend) +
                12 * Math.sin(5 * a + 3.6 * blend) +
                9 * Math.cos(2 * a + blend)) +
            6 * Math.sin(4 * a + 5 * blend);
          path.lineTo(radius * Math.cos(a), radius * Math.sin(a));
        }
        path.closePath();
        return path;
      });
    }
    function draw(time: number) {
      if (!ctx || !node) return;
      if (!reduced.matches || monitor) frame = requestAnimationFrame(draw);
      // Keep the low-power standby rate until a signal actually arrives.
      if (
        time &&
        time - last < (reduced.matches ? 240 : still && !reacting ? 65 : 30)
      )
        return;
      last = time;
      const t = reduced.matches ? 0 : time / 1000;
      const size = node.width;
      ctx.setTransform(size / 600, 0, 0, size / 600, size / 2, size / 2);
      ctx.clearRect(-300, -300, 600, 600);

      const arc = (
        radius: number,
        width: number,
        color: string,
        start = 0,
        end = tau
      ) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.arc(0, 0, radius, start, end);
        ctx.stroke();
      };
      const tick = (
        a: number,
        radius: number,
        length: number,
        color: string,
        width = 1.4
      ) => {
        const x = Math.cos(a),
          y = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(radius * x, radius * y);
        ctx.lineTo((radius + length) * x, (radius + length) * y);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      };
      const input = monitor ? meters?.current?.input : undefined;
      const analyser = speaking ? meters?.current?.output : input;
      if (input) input.getFloatTimeDomainData(waveform);
      const activity = input ? measureInput(waveform) : undefined;
      const strength = activity?.strength ?? 0;
      const pitch = activity?.pitch ?? 0.5;
      reacting = strength > 0.09;
      if (analyser && !reduced.matches && (speaking || reacting))
        analyser.getByteFrequencyData(bins);
      else bins.fill(0);
      for (let i = 0; i < levels.length; i++) {
        const next = (bins[i] / 255) * (speaking ? 1 : strength);
        levels[i] += (next - levels[i]) * (next > levels[i] ? 0.65 : 0.18);
      }
      const pulse = reduced.matches
        ? 0
        : speaking
          ? Math.max(...levels)
          : strength;
      const angle =
        t * (phase === 'working' || phase === 'opening' ? 1.2 : 0.075);
      if (member) {
        // Rotate cached layers at slightly different rates. Only the speaker
        // reads output levels. Background work never samples the microphone.
        const drift = signalSeed + t * (still ? 0.18 : speaking ? 0.55 : 0.85);
        ctx.globalAlpha = still ? 0.38 : 0.74;
        arc(246, 4, ink);
        arc(115, 3, ink);
        if (!still) {
          for (let i = 0; i < 72; i++) {
            const a = (i * tau) / 72;
            tick(
              a,
              259,
              9 + 16 * Math.pow(Math.cos(a - drift), 6) + 14 * levels[i],
              ink,
              5
            );
          }
        }
        ctx.save();
        const expansion = 1 + pulse * 0.09;
        ctx.scale(expansion, expansion);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4;
        contours.forEach((path, i) => {
          ctx.globalAlpha =
            (still ? 0.28 : 0.56) + 0.16 * Math.cos(drift + i * 0.4);
          ctx.save();
          ctx.rotate(drift * 0.4 + 0.26 * Math.sin(drift + i * 0.34));
          ctx.stroke(path);
          ctx.restore();
        });
        ctx.restore();
        if (speaking) {
          ctx.globalAlpha = 1;
          ctx.lineCap = 'round';
          for (let i = -3; i <= 3; i++) {
            const h = 10 + (3 - Math.abs(i)) * 5 + 40 * levels[(i + 3) * 9];
            ctx.beginPath();
            ctx.moveTo(i * 24, -h);
            ctx.lineTo(i * 24, h);
            ctx.lineWidth = 14;
            ctx.strokeStyle = ink;
            ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
        return;
      }
      ctx.globalAlpha = 0.28;
      arc(259, compact ? 9 : 1.5, ink);
      ctx.globalAlpha = 0.85;
      for (let i = 0; i < 2; i++) {
        const a = angle + i * Math.PI - 1.1;
        arc(249, compact ? 10 : 3.5, ink, a, a + 0.66);
        arc(249, compact ? 10 : 3.5, ink, a + 0.78, a + 1.22);
      }
      if (!compact) {
        for (let i = 0; i < 180; i++) {
          const major = i % 15 === 0;
          ctx.globalAlpha = major ? 0.85 : i % 5 === 0 ? 0.6 : 0.34;
          tick(
            (i * tau) / 180,
            271,
            major ? 18 : i % 5 === 0 ? 11 : 6,
            ink,
            major ? 3 : 1.6
          );
        }
        ctx.globalAlpha = 0.3;
        arc(132, 1, ink);
        if (advanced) {
          ctx.setLineDash([2, 6]);
          arc(234, 1.4, ink);
          arc(122, 1.4, ink);
          ctx.setLineDash([]);
        }
      }
      ctx.save();
      const scale = 1 + 0.055 * pulse + (still ? 0 : 0.012 * Math.sin(2 * t));
      ctx.scale(scale, scale);
      ctx.rotate(0.075 * Math.sin(t * 0.65));
      ctx.globalAlpha = compact ? 0.88 : 0.58;
      ctx.lineWidth = compact ? 8 : 1.8;
      contours.forEach((path, i) => {
        const blend = i / contours.length;
        ctx.strokeStyle = blend < 0.33 ? ink : blend < 0.68 ? wave : light;
        ctx.stroke(path);
      });
      ctx.restore();
      // Mirror pitch around the dial. A stronger input brings the two peaks
      // forward even before the wake detector accepts the name.
      if (!compact) {
        ctx.lineCap = 'round';
        for (let i = 0; i < 216; i++) {
          const a = (i * tau) / 216;
          const pos = (1 - Math.sin(a)) * 0.5;
          const peak = 1 / (1 + Math.pow((pos - (0.2 + pitch * 0.6)) * 7, 2));
          const band = levels[Math.round(pos * 90)];
          const energy = reduced.matches
            ? 0
            : band * 0.7 + strength * (0.25 + 0.7 * peak);
          const height =
            4 +
            (still ? 0.4 : 1) *
              (7 + 16 * Math.pow(Math.sin(3 * a + 0.83), 4)) *
              (0.5 + Math.pow(Math.sin(13 * a) * Math.cos(33 * a), 2));
          ctx.globalAlpha = Math.min(1, 0.45 + height / 60 + energy);
          tick(a, 141, height + energy * 50, ink, 2.7);
        }
        ctx.lineCap = 'butt';
      }
      ctx.globalAlpha = 1;
    }
    function resize() {
      if (!node) return;
      cancelAnimationFrame(frame);
      compact = member || (!advanced && node.clientWidth <= 60);
      const style = getComputedStyle(node);
      ink = style.color;
      wave = style.getPropertyValue('--agency-wave').trim();
      light = style.getPropertyValue('--agency-wave-light').trim();
      contours = makeContours();
      node.width = node.height = Math.round(
        node.clientWidth * (member ? 2 : Math.min(devicePixelRatio, 2))
      );
      draw(0);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    // Canvas pixels do not inherit CSS updates when appearance changes.
    const appearance = new MutationObserver(resize);
    appearance.observe(document.documentElement, {
      attributeFilter: ['data-agency-theme'],
    });
    reduced.addEventListener('change', resize);
    resize();
    return () => {
      appearance.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', resize);
    };
  }, [phase, advanced, meters, signalSeed]);
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className="absolute inset-0 size-full"
    />
  );
}
