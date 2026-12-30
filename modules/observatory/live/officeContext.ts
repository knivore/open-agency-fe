import type { AssistantPageContextInput } from '@/components/assistant/AssistantPageContext';
import type { OfficeActivity, Work } from './activity';
import {
  agentStatus,
  type FloorAgent,
  type OfficeFeed,
} from './OfficeWorkspace';
import type { OfficeBoards } from './useOfficeBoards';

type OfficeView = {
  office: OfficeActivity;
  feed: OfficeFeed;
  floor: string;
  roster: FloorAgent[];
  boards?: OfficeBoards['boards'];
  outdoors?: boolean;
  person?: { id?: string; name: string };
  chatPerson?: { id: string; name: string };
  item?: Work;
  room?: string;
  object?: string;
};

// Canvas sprites and their jobs have no DOM text. Use the same records as the roster and inspector.
// Camera focus describes the view. It must never silently select a target for a mutation.
export function officeContext({
  office,
  feed,
  floor,
  roster,
  boards,
  outdoors = false,
  person,
  chatPerson,
  item,
  room,
  object,
}: OfficeView): AssistantPageContextInput {
  const names = new Map(office.people.map((p) => [p.id, p.name]));
  // The roster opens a dialog independently of the camera's last selection.
  const selected = chatPerson ?? (outdoors ? undefined : person);
  const visibleRoster = outdoors ? [] : roster;
  const agent = visibleRoster.find((row) => row.id === selected?.id);
  return {
    surface: 'workspace',
    title: outdoors ? 'Office garden' : 'Live office',
    description: outdoors
      ? 'Outdoor campus view with buildings, garden objects and office activity boards.'
      : 'Indoor office floor with an agent roster, work activity and approval requests.',
    summary: {
      feed,
      outdoors,
      floor: outdoors ? 'Campus' : floor,
      room: outdoors ? undefined : room,
      object: outdoors ? undefined : object,
      rosterSize: office.residents.length,
      onFloor: outdoors ? undefined : visibleRoster.length,
      floorRoster: visibleRoster.slice(0, 8).map((agent) => ({
        name: agent.name,
        status: agentStatus(agent, feed),
      })),
      boards:
        boards &&
        Object.values(boards).map((board) => ({
          heading: board.heading,
          value: board.compact,
          delayed: board.delayed,
        })),
      workItems: office.work.length,
      awaitingApproval: office.work.filter((w) => w.approval).length,
      selectedAgent: selected?.name,
      selectedAgentStatus: agent && agentStatus(agent, feed),
      selectedWork: outdoors || chatPerson ? undefined : item?.title,
      selectedStatus: outdoors || chatPerson ? undefined : item?.status,
      work: office.work.slice(0, 8).map((w) => ({
        title: w.title,
        status: w.status,
        agent: w.agentId ? names.get(w.agentId) : undefined,
      })),
    },
  };
}
