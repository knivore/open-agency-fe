import type { ReactNode } from 'react';
import PageHeader from '@/components/app-shell/PageHeader';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Button } from '@/components/library/shadcn/button';
import {
  Undo2,
  Redo2,
  Grid2X2,
  Layers,
  PanelRightOpen,
  PanelRightClose,
  Armchair,
  BrickWall,
  Ellipsis,
  MousePointer2,
  Play,
  WandSparkles,
} from 'lucide-react';
import styles from '../app/BuilderToolbar.module.css';

const tools = [
  ['select', 'Select', MousePointer2],
  ['build', 'Build', BrickWall],
  ['furnish', 'Furnish', Armchair],
  ['design', 'Design', WandSparkles],
  ['test', 'Test', Play],
  ['more', 'More', Ellipsis],
] as const;

export type BuilderTool = (typeof tools)[number][0] | 'publish';
export const panelTitle: Record<BuilderTool, string> = {
  select: 'Selection',
  build: 'Rooms & walls',
  furnish: 'Furniture',
  design: 'Design',
  test: 'Test access',
  more: 'More',
  publish: 'Save & publish',
};

export function BuilderTools({
  tool,
  onChoose,
}: {
  tool: BuilderTool;
  onChoose: (tool: BuilderTool) => void;
}) {
  return (
    <nav className={styles.rail} aria-label="Builder tools">
      {tools.map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          aria-pressed={tool === id}
          onClick={() => onChoose(id)}
        >
          <Icon size={19} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  );
}

type ToolbarProps = {
  tool: BuilderTool;
  preview: boolean;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  trayVisible: boolean;
  onToggleTray: () => void;
  onPublish: () => void;
  viewerMaps: { id: string; name: string }[];
  selectedViewerMapId: string | null;
  setViewerMapId: (id: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  draftSaveStatus: string;
  setHistoryTarget: (node: HTMLDivElement | null) => void;
  children?: ReactNode;
};

export function BuilderToolbar({
  tool,
  preview,
  collapsed,
  setCollapsed,
  trayVisible,
  onToggleTray,
  onPublish,
  viewerMaps,
  selectedViewerMapId,
  setViewerMapId,
  canUndo,
  canRedo,
  undo,
  redo,
  draftSaveStatus,
  setHistoryTarget,
  children,
}: ToolbarProps) {
  return (
    <div className={styles.toolbar} role="group" aria-label="Editing history">
      <PageHeader
        compact
        title={
          <>
            <Layers size={22} aria-hidden />
            Observatory Builder
          </>
        }
      />
      <label className={styles.floor}>
        <NativeSelect
          aria-label="Editing floor"
          value={selectedViewerMapId ?? ''}
          onChange={(event) => {
            setViewerMapId(event.target.value);
          }}
        >
          {viewerMaps.map((map) => (
            <option key={map.id} value={map.id}>
              {map.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Undo"
        title="Undo · Ctrl Z"
        disabled={!canUndo}
        onClick={undo}
      >
        <Undo2 />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Redo"
        title="Redo · Ctrl Shift Z"
        disabled={!canRedo}
        onClick={redo}
      >
        <Redo2 />
      </Button>
      <div ref={setHistoryTarget} />
      <Button
        size="sm"
        variant="ghost"
        disabled={preview}
        aria-pressed={trayVisible}
        title="Quick tray"
        aria-label="Quick tray"
        onClick={onToggleTray}
      >
        <Grid2X2 />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
        title={collapsed ? 'Expand panel' : 'Collapse panel'}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <PanelRightOpen /> : <PanelRightClose />}
      </Button>
      <span
        role="status"
        title={draftSaveStatus}
        data-saved={draftSaveStatus === 'Draft saved in this browser'}
      >
        {draftSaveStatus === 'Draft saved in this browser'
          ? 'Draft saved'
          : draftSaveStatus}
      </span>
      <Button
        size="sm"
        aria-pressed={tool === 'publish'}
        disabled={preview}
        onClick={onPublish}
      >
        Publish
      </Button>
      {children}
    </div>
  );
}
