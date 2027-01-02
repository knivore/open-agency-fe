import type { TranscriptDecision } from '@/lib/api/backend/conversations';
import type { JsonObject } from '@/types/api';
import { isApiError } from '@/lib/api/errors';
import type { DocumentUploadMode } from '@/types/documents';

export const CHAT_AUDIO_EXTENSIONS = /\.(wav|webm|ogg|opus|mp3|m4a|mp4|flac|aac)$/i;

export type LiveReview = {
  id: string;
  messageId: string;
  originId: string;
  expiresAt: number;
};

export type LiveRecording = {
  file: File;
  // Undefined uses the current turn. Null means screening explicitly found no active job.
  screenedTarget?: string | null;
  recordingId?: string;
  review?: LiveReview;
};

type ReplayTarget = ReturnType<typeof import('@/lib/assistant/events').focusedReplay>;
export type QueuedRecording = LiveRecording & { pageContext?: JsonObject; replay?: ReplayTarget };

export type VoiceUpload = {
  replay?: ReplayTarget;
  review?: LiveReview;
  clientDecision?: { text: string; result: TranscriptDecision };
  pageContext?: JsonObject;
  file: File;
  conversationId: string;
  recordingId: string;
  stopTarget?: string;
  viaLive: boolean;
};

export function canRetryVoiceUpload(error: unknown) {
  return (
    isApiError(error) &&
    (error.code === 'NETWORK_ERROR' ||
      error.code === 'REQUEST_ABORTED' ||
      [410, 502, 504].includes(error.status))
  );
}

export const conversationUploadModes: Array<{ value: DocumentUploadMode; label: string }> = [
  { value: 'context', label: 'Use in this chat' },
  { value: 'vector', label: 'Save for retrieval' },
  { value: 'both', label: 'Use now and save' },
];

export const MAX_QUEUED_LIVE_RECORDINGS = 3;
