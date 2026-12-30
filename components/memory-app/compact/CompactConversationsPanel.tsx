import { useCompactConversations } from './useCompactConversations';
import { CompactConversationForm } from './CompactConversationForm';
import { SavedCompactPacks } from './SavedCompactPacks';
import { CompactBackfill } from './CompactBackfill';

export function CompactConversationsPanel(props: Parameters<typeof useCompactConversations>[0]) {
  const model = useCompactConversations(props);
  return (
    <div className="space-y-5">
      <CompactConversationForm model={model} />
      <SavedCompactPacks model={model} />
      <CompactBackfill model={model} />
    </div>
  );
}
