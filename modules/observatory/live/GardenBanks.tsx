import { memo, useId, useSyncExternalStore } from 'react';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import { Amenity } from './GardenArt';
import type { Facade } from './Pavilion';

export function GroundPatterns({ id, winter }: { id: string; winter: boolean }) {
  return (
    <>
      <pattern id={id + 'grass'} width="48" height="40" patternUnits="userSpaceOnUse">
        <rect width="48" height="40" fill={winter ? '#e1f0f3' : '#9ecf85'} />
        <path
          d="M3 8h1v1h1v-2h1v3H4V9H3ZM27 25h.9v1H29v-2h1v3h-2v-1h-1ZM39 5h1v1h2v1h-3ZM7 29h2v.8H7ZM19 15h1v1h-1ZM43 19h2v1h-2ZM36 36h1v1h-1Z"
          fill={winter ? '#b8d7e9' : '#7eb774'}
        />
        <path
          d="M6 8h1v1H6ZM17 26h1v1h-1ZM25 6h2v1h-2ZM41 5h1V4h1v2h-2ZM9 28h1v1H9ZM30 24h1v1h-1ZM42 18h1v1h-1Z"
          fill={winter ? '#fcffff' : '#c3df87'}
        />
        <path d="M14 34h3v1h-3ZM34 13h2v1h-2Z" fill={winter ? '#d1e2ea' : '#77af66'} />
        <path d="M14 33h1v1h-1ZM16 32h1v1h-1ZM35 12h1v1h-1Z" fill={winter ? 'white' : '#fff2b5'} />
      </pattern>
      <pattern id={id + 'stones'} width="20" height="10" patternUnits="userSpaceOnUse">
        <rect width="20" height="10" fill="#dfbd91" />
        <path
          d="M.2 .2h9.5v4.5H.2ZM10.2 .2h9.5v4.5h-9.5ZM0 5.2h4.7v4.5H0ZM15.2 5.2H20v4.5h-4.8Z"
          fill="#efd4a4"
        />
        <rect x="5.2" y="5.2" width="9.5" height="4.5" fill="#f1d9ab" />
        <path
          d="M.5 .6H9M10.5 .6H19M5.5 5.6H14M0 5.6H4M15.5 5.6H20"
          stroke="#ffe9bf"
          strokeWidth=".45"
        />
        <path d="M2 3h1M12 7h1.3M16 1.8h.8M18 8h.7" stroke="#e7c798" strokeWidth=".6" />
      </pattern>
    </>
  );
}

// Portrait viewports extend past the 24-tile campus. Keep the banks and
// woodland fixed in world space, beyond all editable tiles and paths.
const groves = [
  [4, 5],
  [16, 7],
  [34, 8],
  [183, 6],
  [204, 4],
  [221, 8],
  [237, 10],
  [23, 17],
  [68, 14],
  [79, 19],
  [91, 21],
  [156, 15],
  [216, 19],
  [226, 20],
  [10, 34],
  [27, 37],
  [40, 33],
  [54, 40],
  [137, 28],
  [150, 37],
  [165, 34],
  [175, 42],
  [211, 40],
  [234, 46],
];

function Grove({ snow, facade }: { snow: boolean; facade: Facade }) {
  return (
    <>
      {groves.map(([x, y], i) => (
        <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
          <Amenity
            item={{ kind: i % 5 === 3 ? 'flowers' : 'tree', x, y }}
            facade={facade}
            compact={false}
            inUse={false}
            lit={false}
            snow={snow}
          />
        </g>
      ))}
    </>
  );
}

// The camera centers a fitted floor whenever it is narrower than the viewport.
// Use the campus's ten drawing units per tile so the margins pan and zoom with it.
export const OfficeGrounds = memo(function OfficeGrounds({
  camera,
  columns,
  snow,
}: {
  camera: LiveCamera;
  columns: number;
  snow: boolean;
}) {
  const id = useId().replaceAll(':', '');
  const view = useSyncExternalStore(camera.subscribe, camera.overview);
  if (!view || view.width - columns < 0.01) return null;
  const gap = (view.width - columns) * 5;
  const top = (view.y - view.height / 2) * 10;
  const height = view.height * 10;
  return (
    <svg
      aria-hidden="true"
      pointerEvents="none"
      shapeRendering="crispEdges"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      viewBox={`${-gap} ${top} ${view.width * 10} ${height}`}
      preserveAspectRatio="none"
    >
      <defs>
        <GroundPatterns id={id} winter={snow} />
        <g id={id + 'grove'}>
          <Grove snow={snow} facade="atrium" />
        </g>
        <pattern id={id + 'trees'} width="260" height="140" patternUnits="userSpaceOnUse">
          <use href={'#' + id + 'grove'} transform="translate(14 12)" />
          <use href={'#' + id + 'grove'} transform="translate(247 82) scale(-1 1)" />
        </pattern>
      </defs>
      {[0, 47].map((offset) => (
        <g
          key={offset}
          transform={offset ? `translate(${columns * 10} ${-offset})` : 'scale(-1 1)'}
        >
          <rect y={top + offset} width={gap} height={height} fill={`url(#${id}grass)`} />
          <rect
            y={top + offset}
            width={Math.min(7, gap)}
            height={height}
            fill={`url(#${id}stones)`}
          />
          <rect y={top + offset} width={gap} height={height} fill={`url(#${id}trees)`} />
          <rect y={top + offset} width={gap} height={height} fill="#30485826" />
        </g>
      ))}
    </svg>
  );
});

export const GardenBanks = memo(function GardenBanks({
  snow,
  facade,
  height,
}: {
  snow: boolean;
  facade: Facade;
  height: number;
}) {
  const stream =
    'M0 6H21V10H30V14H56V11H69V7H78V3H101V1H129V5H150V9H161V13H171V17H194V14H215V9H228V6H240';
  const water = snow ? '#a7d5e7' : '#68bbce';
  const bank = snow ? '#cadfe9' : '#70ad73';
  const groveId = useId().replaceAll(':', '') + 'grove';
  const trees = <use href={'#' + groveId} />;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <g id={groveId}>
          <Grove snow={snow} facade={facade} />
        </g>
      </defs>
      <g transform="translate(0 -163)">{trees}</g>
      <g transform="translate(0 -105)">
        <path d={stream} stroke={bank} strokeWidth="24" fill="none" />
        <path d={stream} stroke={snow ? '#f6fcff' : '#e7cd95'} strokeWidth="20" fill="none" />
        <path d={stream} stroke={water} strokeWidth="16" fill="none" />
        <path
          d="M3 3h14M11 8h3M34 16h7M52 10h11M65 14h6M89 3h3M94 3h6M111 6h12M120 -3h3M145 9h11M181 16h6M199 11h10M214 13h3M232 6h5"
          fill="none"
          stroke="#dcf5f7"
        />
      </g>
      <g transform="translate(0 -53)">{trees}</g>
      <g transform={'translate(240 ' + (height * 10 + 23) + ') scale(-1 1)'}>{trees}</g>
      <g transform={'translate(0 ' + (height * 10 + 102) + ')'}>{trees}</g>
    </g>
  );
});
