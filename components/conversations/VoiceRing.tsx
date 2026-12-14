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
}: {
  phase: VoiceControlPhase;
  advanced: boolean;
  meters: VoiceMeters;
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
    const monitor =
      phase === 'standby' || phase === 'listening' || phase === 'hearing' || phase === 'working';
    const still = phase === 'idle' || phase === 'standby';
    let reacting = false;
    function draw(time: number) {
      if (!ctx || !node) return;
      if (!reduced.matches || monitor) frame = requestAnimationFrame(draw);
      // Keep the low-power standby rate until a signal actually arrives.
      if (time && time - last < (reduced.matches ? 240 : still && !reacting ? 65 : 30)) return;
      last = time;
      const t = reduced.matches ? 0 : time / 1000;
      const size = node.width;
      ctx.setTransform(size / 600, 0, 0, size / 600, size / 2, size / 2);
      ctx.clearRect(-300, -300, 600, 600);
      const cyan = '#83f6ff';
      const dim = '#2b7c91';
      const arc = (radius: number, width: number, color: string, start = 0, end = tau) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.arc(0, 0, radius, start, end);
        ctx.stroke();
      };
      const tick = (a: number, radius: number, length: number, color: string, width = 1.4) => {
        const x = Math.cos(a),
          y = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(radius * x, radius * y);
        ctx.lineTo((radius + length) * x, (radius + length) * y);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      };
      const input = monitor ? meters.current?.input : undefined;
      const analyser = speaking ? meters.current?.output : input;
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
      const breath = (Math.sin(t * 1.55) + 1) * 0.5;
      ctx.globalAlpha = still ? Math.min(1, 0.62 + breath * 0.23 + strength * 0.6) : 1;
      const angle = t * (phase === 'working' || phase === 'opening' ? 1.4 : 0.095);
      const r = advanced ? 137 : 191;
      const halo = ctx.createRadialGradient(0, 0, r - 58, 0, 0, r + 55);
      halo.addColorStop(0, '#00bfff00');
      halo.addColorStop(0.51, advanced ? '#009fc752' : '#009fc72a');
      halo.addColorStop(1, '#00bfff00');
      ctx.fillStyle = halo;
      ctx.fillRect(-260, -260, 520, 520);
      ctx.shadowColor = reacting ? '#26ffd4' : '#14eaff';
      ctx.shadowBlur = size / 65;
      // Keep the ring legible at companion size, where a desktop stroke is subpixel.
      if (compact) {
        ctx.shadowBlur = size / 12;
        arc(r, 72, '#06d6c36b');
      }
      const pulse = reduced.matches ? Number(reacting) : strength;
      arc(
        r,
        (compact ? 18 : advanced ? 2.6 : 2) + pulse * (compact ? 28 : 4),
        reacting ? '#63ffdc' : compact ? '#47ffee' : '#b7fcff'
      );
      ctx.shadowBlur = 0;
      // Mirror the voice bands across the dial. Higher notes lift the two
      // brightest clusters, and louder sounds extend the surrounding ticks.
      const inputBar = (a: number, base: number, span: number) => {
        if (!reacting || reduced.matches) return;
        const position = (1 - Math.sin(a)) * 0.5;
        const distance = (position - (0.2 + pitch * 0.6)) * 7;
        const peak = 1 / (1 + distance * distance);
        const band = levels[Math.round(position * 90)];
        const height = span * Math.min(1, strength * (0.24 + peak * 0.74) + band * 0.56);
        tick(a, base, height, peak > 0.7 ? '#c4fff1' : '#4affce', compact ? 8 : 3.2);
      };
      if (advanced) {
        // Nested scales move at different speeds. Only the inner spokes
        // follow audio so the navigation around the ring stays legible.
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 140);
        glow.addColorStop(0, '#24788d78');
        glow.addColorStop(1, '#13374908');
        ctx.fillStyle = glow;
        ctx.fillRect(-140, -140, 280, 280);
        for (const radius of [106, 114, 153, 174, 202, 238, 264, 273])
          arc(radius, 1, radius === 114 ? '#74dce8' : dim);
        for (let i = 0; i < 8; i++) {
          const a = angle * 0.45 + (i * tau) / 8;
          arc(260, 5, i % 3 ? '#3db9d3' : '#91eaff', a + 0.04, a + 0.6);
          arc(233, 2, '#51909c', -a, -a + 0.42);
          arc(200, 4, i % 2 ? cyan : '#3c7b90', -a + 0.03, -a + 0.65);
          arc(165, 2, cyan, a + 0.18, a + 0.59);
          ctx.save();
          ctx.rotate(a + 0.11);
          ctx.fillStyle = '#bffbff';
          ctx.beginPath();
          ctx.moveTo(212, 0);
          ctx.lineTo(224, -5);
          ctx.lineTo(224, 5);
          ctx.fill();
          ctx.restore();
        }
        for (let i = 0; i < 180; i++) {
          const a = (i * tau) / 180;
          tick(a, 278, i % 5 ? 5 : 12, i % 5 ? dim : cyan, 1.2);
          tick(
            a,
            119,
            5 + 4 * breath + (speaking ? levels[Math.round(Math.abs(Math.sin(a)) * 83)] * 30 : 0),
            '#a5e3ef',
            1.6
          );
          inputBar(a, 119, 41);
          tick(a - angle * 0.25, 182, i % 5 ? 3 : 10, i % 5 ? dim : '#d6fcff', i % 5 ? 1 : 3);
          if (i % 3 === 0) tick(a, 243, i % 9 ? 4 : 9, i % 9 ? dim : cyan, 2.5);
        }
        if (speaking || phase === 'hearing') {
          for (let i = -40; i <= 40; i++) {
            const amplitude = 2 + levels[Math.abs(i) * 2] * 39 * (1 - Math.abs(i) / 45);
            ctx.fillStyle = cyan;
            ctx.fillRect(i * 2.85 - 1, -amplitude, 1.8, amplitude * 2);
          }
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const a = (i * tau) / 4 + angle;
          arc(217, 8, i % 2 ? '#4dd9e7' : cyan, a + 0.03, a + 0.52);
          arc(217, 3, dim, a + 0.52, a + 0.78);
        }
        for (let i = 0; i < 160; i++) {
          const a = (i * tau) / 160;
          const length =
            5 +
            4 * breath +
            (speaking ? levels[Math.round(85 * Math.abs(Math.sin(a * 2)))] * 43 : 0);
          tick(a, 241, length, i % 4 ? '#72dce9' : '#c6ffff', 1.6);
          inputBar(a, 241, 50);
        }
      }
    }
    function resize() {
      if (!node) return;
      cancelAnimationFrame(frame);
      compact = !advanced && node.clientWidth <= 60;
      node.width = node.height = Math.round(node.clientWidth * Math.min(devicePixelRatio, 2));
      draw(0);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    reduced.addEventListener('change', resize);
    resize();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', resize);
    };
  }, [phase, advanced, meters]);
  return <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />;
}
