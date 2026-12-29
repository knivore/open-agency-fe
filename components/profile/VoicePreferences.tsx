import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FormField, FormSection } from '@/components/app-shell/FormSection';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { NativeSelect } from '@/components/library/shadcn/select';
import { conversationsApi } from '@/lib/api/backend/conversations';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { followupSeconds, useVoicePreferences } from '@/lib/voicePreferences';

export default function VoicePreferences({ userId }: { userId: string }) {
  const id = useId();
  const { settings, update } = useVoicePreferences(userId);
  const { data } = useQuery({
    queryKey: queryKeys.backendMainAgent(),
    queryFn: () => conversationsApi.getMainAgent(),
    staleTime: 60000,
    retry: false,
  });
  const name = data?.name?.trim();
  return (
    <FormSection
      title="Hands-free voice"
      description="Advanced resumes wake-name standby when you open Workspace in this browser. Hiding the tab pauses listening. Turn voice off to stop automatic standby."
    >
      <div className="space-y-5">
        {(
          [
            [
              'enabled',
              'Enable hands-free voice',
              name
                ? `With wake mode on, say “Hey ${name}” to start. Standby audio stays on this device.`
                : 'The wake phrase follows your main agent’s name.',
            ],
            [
              'always',
              'Always listen without a wake word',
              'Nearby speech can be sent for transcription and treated as a request. This mode requires a microphone click on each fresh Workspace visit.',
            ],
            ['interrupt', 'Allow voice interruptions', 'Keep listening while speaking. Agency checks overlapping speech locally before interrupting the reply.'],
            ['spoken', 'Speak replies aloud', 'Read replies to your voice requests automatically.'],
          ] as const
        ).map(([key, title, description]) => (
          <div className="flex items-start gap-3" key={key}>
            <Checkbox
              id={id + key}
              className="mt-1"
              checked={settings[key]}
              aria-describedby={id + key + '-hint'}
              onCheckedChange={(value) => update({ [key]: value === true })}
            />
            <div>
              <label htmlFor={id + key} className="text-sm font-medium">
                {title}
              </label>
              <p id={id + key + '-hint'} className="text-sm text-muted-foreground">
                {description}
              </p>
            </div>
          </div>
        ))}
        <FormField
          label="Return to wake word after"
          htmlFor={id + 'timeout'}
          disabled={settings.always}
          description="You can ask follow-up questions without repeating the name during this interval."
        >
          <NativeSelect
            id={id + 'timeout'}
            disabled={settings.always}
            value={settings.seconds}
            onChange={(event) => update({ seconds: Number(event.target.value) })}
          >
            {followupSeconds.map((value) => (
              <option key={value} value={value}>
                {value} seconds
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
    </FormSection>
  );
}
