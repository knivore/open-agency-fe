const styles = {
  atrium: {
    label: 'Glass atrium',
    roof: '#267d86',
    wall: '#f5e4c4',
    trim: '#b87954',
    windows: '#5aa7bc',
    shape: 'glass',
  },
  studio: {
    label: 'Brick studio',
    roof: '#c4573e',
    wall: '#e7a06b',
    trim: '#954940',
    windows: '#669ca5',
    shape: 'gable',
  },
  terrace: {
    label: 'Roof garden',
    roof: '#398063',
    wall: '#f5d79e',
    trim: '#997556',
    windows: '#508c98',
    shape: 'terrace',
  },
  tower: {
    label: 'Clock house',
    roof: '#465689',
    wall: '#f5e2c9',
    trim: '#9c6d62',
    windows: '#709db6',
    shape: 'clock',
  },
} as const;
export const buildingLabel = (index: number) =>
  index < 26 ? String.fromCharCode(65 + index) : String(index + 1);

const office = ['atrium', 'studio', 'terrace', 'tower'] as const;
type Floor = { id?: string; name?: string };
export type Facade = keyof typeof styles;
export function exterior(_floors: Floor[], index: number): Facade {
  return office[index % office.length];
}

const ink = '#283443';
function Roof({ facade, roof, snow }: { facade: Facade; roof: string; snow: boolean }) {
  const shape = styles[facade].shape;
  return (
    <>
      <path d="M-34 9H34V14H-34Z" fill={ink} />
      <path d="M-33 9H33V12H-33Z" fill={roof} />
      {shape === 'glass' && (
        <>
          <path d="M-34 11V5H-21L-14 0H14L21 5H34V11Z" fill={ink} />
          <path d="M-32 10V6H32V10ZM-19 6L-13 1H13L19 6Z" fill={roof} />
          {[-29, -21, 15, 23].map((x) => (
            <path key={x} d={`M${x} 7h6v2h-6Z`} fill="#99e4d9" />
          ))}
          <path d="M-12 2H12M-6 1V5M0 1V5M6 1V5" stroke="#b0ede1" />
        </>
      )}
      {shape === 'gable' && (
        <>
          <path d="M-35 11L-24 0L-14 7H14L24 0L35 11V13H-35Z" fill={ink} />
          <path d="M-33 11L-24 2L-14 9H14L24 2L33 11Z" fill={roof} />
          {[-24, 24].map((x) => (
            <g key={x} transform={`translate(${x} 7)`}>
              <path d="M-3 3L0-1L3 3Z" fill="#ffeab8" />
              <rect x="-1" y="1" width="2" height="2" fill={ink} />
            </g>
          ))}
        </>
      )}
      {shape === 'terrace' && (
        <>
          <path d="M-32 9V6H-15V2H15V6H32V9" fill={ink} />
          {[-30, -24, -18, 18, 24, 30].map((x, i) => (
            <g key={x} transform={`translate(${x} 8)`}>
              <path d="M-3 0V-4H-1V-6H2V-4H3V0" fill={i % 2 ? '#438350' : '#2b7159'} />
              <path d="M-2-3V-5H1V-4H0V-3Z" fill="#a9d369" />
              <path d="M-3 -1H3V1H-3Z" fill="#bb6849" />
            </g>
          ))}
        </>
      )}
      {shape === 'clock' && (
        <>
          <path d="M-34 11L-30 4H12L22 0L32 4L34 11Z" fill={ink} />
          <path d="M-32 11L-29 5H29L32 11Z" fill={roof} />
          <circle cx="22" cy="7" r="5" fill="#ffe8b2" stroke={ink} />
          <path d="M22 4V7H25" stroke={ink} fill="none" />
        </>
      )}

      {snow && (
        <path d="M-34 10H-19V12H-26V13H-29V12H-34ZM17 10H34V12H29V13H28V12H17Z" fill="#f5ffff" />
      )}
    </>
  );
}

// Geometry stays inside the seven-by-five lot, even at the north or side boundaries.
// Only the ground floor changes its window spacing around the actual entrance.
export function Pavilion({
  name,
  index,
  levels,
  lit,
  door,
  facade,
  snow,
}: {
  name?: string;
  index: number;
  levels: number;
  lit: boolean;
  door: number;
  facade: Facade;
  snow: boolean;
}) {
  const { roof, wall, trim, windows, shape, label } = styles[facade];
  const count = Math.min(3, Math.max(1, levels));
  // A three-storey roof must still fit a lot on the top edge of the map.
  const top = 40 - (count - 1) * 10;
  const glass = lit ? '#ffd37e' : windows;
  const striped = shape === 'gable';
  return (
    <g data-facade={facade}>
      <title>{label + ' · ' + levels + (levels === 1 ? ' level' : ' levels')}</title>
      <rect x="-32" y={top + 3} width="66" height={51 - top} fill="#3c4e4754" />
      <rect x="-33" y={top} width="66" height={52 - top} fill={ink} />
      <rect x="-32" y={top + 1} width="64" height={50 - top} fill={wall} />
      <rect x="29" y={top + 1} width="3" height={50 - top} fill={trim} />
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(0 ${40 - 10 * i})`}>
          <rect x="-32" width="64" height="1.5" fill={trim} />
          {[-25, -13, 0, 13, 25].map((x) =>
            !i && Math.abs(x - door * 10) < 12 ? null : (
              <g key={x} transform={`translate(${x} 2)`}>
                <rect x="-5" y=".5" width="10" height="7" fill={ink} />
                <rect x="-4" y="1.5" width="8" height="5" fill={glass} />
                <path d="M-4 1.5H1L-4 6.5Z" fill={lit ? '#fff2bb' : '#ffffff85'} />
                <path d="M0 1V7M-4 3H4" stroke={ink} strokeWidth=".65" />
                <path d="M-6 7H6V8H-6Z" fill="#fff0ce" />
                {striped && i === 0 && <path d="M-5 0h10v2h-10Z" fill={roof} />}
              </g>
            )
          )}
        </g>
      ))}
      <g transform={`translate(0 ${top - 13})`}>
        <Roof facade={facade} roof={roof} snow={snow} />
        <rect x={name ? -24 : -14} y="4" width={name ? 48 : 28} height="9" fill={ink} />
        <text x="0" y="10.8" fontWeight="bold" textAnchor="middle" fontSize="6" fill="#fff7e4">
          {name ? (name.length <= 8 ? name : name.slice(0, 7) + '…') : buildingLabel(index)} · {levels}F
        </text>
      </g>
      <g transform={`translate(${door * 10} 0)`}>
        <rect x="-7" y="40" width="14" height="12" fill={ink} />
        <path d="M-5 51V42H-1V51ZM1 51V42H5V51Z" fill={glass} />
        <path d="M-5 43h3l-3 4ZM1 43h3l-3 4Z" fill="#dcfaf2" />
        <path d="M-2 46v2M2 46v2" stroke="#ffd476" />
        <path d="M-9 39H9V43H-9Z" fill={ink} />
        <rect x="-8" y="39" width="16" height="3" fill={roof} />
        {striped ? (
          [-7, -2, 3].map((x) => (
            <rect key={x} x={x} y="39" width="2.5" height="3" fill="#fff1c8" />
          ))
        ) : (
          <path d="M-8 39H8V40H-8Z" fill="#fff1c8" />
        )}
        <path d="M-8 52h16v2h-16Zm-1 2h18v2h-18Z" fill="#ac8e78" />
        <path d="M-8 52h16M-9 54h18" stroke="#fff0d2" />
      </g>
    </g>
  );
}
