import { useEffect, useId, useRef, useState } from 'react';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import { Button } from '@/components/library/shadcn/button';
import type { VoiceMeters } from './VoiceRing';
import type { WakeTrainingUpdate } from './wake/localWake';

export function LearnWakePhrase({ name, learned, available, training, onStart, onCancel, onForget }: {
  name: string;
  learned: boolean;
  available: boolean;
  training: WakeTrainingUpdate | 'timedOut' | null;
  onStart: () => void;
  onCancel: () => void;
  onForget: () => void;
}) {
  const recording = training !== null && training !== 'timedOut';
  return (
    <div className="w-72 max-w-full p-2 text-foreground">
      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel training</Button>
        ) : (
          <>
            <Button type="button" size="sm" disabled={!available} onClick={onStart}>
              {learned ? 'Relearn wake phrase' : 'Learn my wake phrase'}
            </Button>
            {learned && <Button type="button" size="sm" variant="ghost" onClick={onForget}>Forget</Button>}
          </>
        )}
      </div>
      {recording && <div className="my-3 flex gap-2" aria-hidden>
        {[0,1,2].map(i => <span key={i} className={i < training.count ? 'h-2 flex-1 rounded bg-primary' : 'h-2 flex-1 rounded bg-muted'}/>)}
      </div>}
      <p role="status" className="mt-1 text-xs leading-5 text-muted-foreground">
        {training === 'timedOut' ? 'Training timed out. Try again when you’re ready to speak.' : recording
          ? `${training.retry ? 'Try that example again. ' : ''}Say “Hey ${name}” and pause. Example ${training.count + 1} of 3.`
          : learned ? 'Your pronunciation is learned on this device.'
            : available ? 'Say the wake phrase three times. Your examples stay on this device.'
              : 'Enable wake detection and wait for Standby to train your pronunciation.'}
      </p>
    </div>
  );
}

export function WakePronunciation({ name, value, disabled, onSave, test, onTest, onCancelTest }: {
  name: string;
  value: string;
  disabled: boolean;
  onSave: (spelling: string) => void;
  test?: 'idle' | 'listening' | 'heard' | 'missed';
  onTest: () => void;
  onCancelTest: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const spelling = draft.trim().replace(/^hey[ ,]+/i, '').trim();
  const invalid = Boolean(spelling && (!/^[a-z0-9 '-]+$/i.test(spelling) || !/[a-z0-9]/i.test(spelling)));
  return (
    <div className="w-72 max-w-full p-2 text-foreground">
      <FormField label="Name pronunciation" htmlFor={id} className="[&_label]:text-foreground"
        error={invalid ? 'Use English letters, numbers, spaces or hyphens.' : undefined}>
        <Input id={id} value={draft} placeholder={name} disabled={disabled} maxLength={48}
          autoComplete="off" spellCheck={false} className="bg-card text-foreground"
          onChange={(event) => setDraft(event.target.value)} />
      </FormField>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Spell the name as you say it, without “Hey”. Try “Jar viss” for Jarvis. This device also keeps the original pronunciation.
      </p>
      <div className="mt-2 flex gap-2">
        <Button type="button" size="sm" disabled={disabled || invalid || !spelling || spelling === value}
          onClick={() => onSave(spelling)}>Save pronunciation</Button>
        {value && <Button type="button" size="sm" variant="ghost" disabled={disabled}
          onClick={() => onSave('')}>Reset</Button>}
      </div>
      {test && (
        <div className="mt-3 border-t border-border pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={test === 'listening'} onClick={onTest}>
              {test === 'heard' || test === 'missed' ? 'Test again' : 'Test wake phrase'}
            </Button>
            {test === 'listening' && (
              <Button type="button" size="sm" variant="ghost" onClick={onCancelTest}>Cancel test</Button>
            )}
          </div>
          <p role="status" className="mt-1 text-xs leading-5 text-muted-foreground">
            {test === 'listening' && <>Say “Hey {name}” as you normally would. This test stays on your device.</>}
            {test === 'heard' && 'Wake phrase recognized.'}
            {test === 'missed' && 'Wake phrase missed. Try again or train your pronunciation.'}
          </p>
        </div>
      )}
    </div>
  );
}

export function VoiceInput({
  value, onChange, meters, active, disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  meters: VoiceMeters;
  active: boolean;
  disabled: boolean;
}) {
  const id = useId();
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const level = useRef<HTMLMeterElement>(null);
  useEffect(() => {
    const devices = navigator.mediaDevices;
    if (!devices?.enumerateDevices) return;
    let current = true;
    // Labels become available after consent. Listing devices must never open a mic.
    const refresh = () => void devices.enumerateDevices().then((list) => {
      if (current) setInputs(list.filter((item) => item.kind === 'audioinput' && item.deviceId && item.label));
    }).catch(() => {});
    refresh();
    devices.addEventListener?.('devicechange', refresh);
    return () => {
      current = false;
      devices.removeEventListener?.('devicechange', refresh);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const samples = new Float32Array(1024);
    const timer = window.setInterval(() => {
      const meter = level.current;
      const analyser = meters.current?.input;
      if (!meter || !meter.getClientRects().length || !analyser) return;
      // In standby measure exactly what is reaching the keyword detector.
      if (meters.current?.wakeLevel !== undefined) {
        meter.value = Math.max(0, 60 + 20 * Math.log10(meters.current.wakeLevel));
        return;
      }
      // Show only a local signal level while the picker is visible.
      analyser.getFloatTimeDomainData(samples);
      let power = 0;
      for (const sample of samples) power += sample * sample;
      meter.value = Math.max(0, 60 + 10 * Math.log10(power / samples.length));
    }, 100);
    return () => window.clearInterval(timer);
  }, [active, meters]);

  if (!inputs.length && !value) return null;
  const missing = value && !inputs.some((input) => input.deviceId === value);
  const system = inputs.find((input) => input.deviceId === 'default');
  return (
    <div className="w-72 max-w-full p-2">
      <FormField label="Microphone" htmlFor={id} className="[&_label]:text-foreground">
        <NativeSelect id={id} value={value} disabled={disabled}
          className="bg-card text-foreground"
          onChange={(event) => onChange(event.target.value)}>
          <option value="">{system?.label || 'System default'}</option>
          {missing && <option value={value} disabled>Saved microphone unavailable</option>}
          {inputs.filter((input) => input !== system).map((input) => (
            <option key={input.deviceId} value={input.deviceId}>{input.label}</option>
          ))}
        </NativeSelect>
      </FormField>
      {active && (
        <label className="mt-2 flex items-center gap-3 text-xs text-foreground">
          Input level
          <meter ref={level} min={0} max={60} className="min-w-0 flex-1" />
        </label>
      )}
    </div>
  );
}
