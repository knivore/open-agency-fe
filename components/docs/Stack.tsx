export default function Stack() {
  // The three layers share one projection so the guides and pins remain aligned at any size.
  return (
    <svg aria-hidden="true" viewBox="0 0 500 360" fill="none">
      <defs>
        <pattern id="iso" width="96" height="48" patternUnits="userSpaceOnUse">
          <path d="M0 0L96 48M96 0L0 48" stroke="#90b29d" strokeDasharray="2 6" />
        </pattern>
        <radialGradient id="fade">
          <stop offset=".55" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="edge">
          <ellipse cx="250" cy="180" rx="264" ry="200" fill="url(#fade)" />
        </mask>
        <path
          id="plate"
          d="M124 90Q117 85 126 80L238 22Q250 16 262 22L374 80Q383 85 376 90L262 150Q250 156 238 150Z"
        />
        <path
          id="edgePlate"
          d="M121 85V95Q121 98 127 101L237 160Q250 166 263 160L373 101Q379 98 379 95V85Z"
        />
        <g id="cross" stroke="#345844">
          <circle r="6" />
          <path d="M-12 0H12M0 -12V12" />
        </g>
        <g id="pin" stroke="#493916">
          <rect x="-3.6" y="-16" width="7.2" height="20" rx="3" fill="#e1aa39" />
          <ellipse cy="-15" rx="3.5" ry="2.5" fill="#ffe083" />
        </g>
      </defs>
      <rect width="500" height="360" fill="url(#iso)" mask="url(#edge)" />
      <use href="#cross" x="85" y="33" />
      <use href="#cross" x="462" y="127" />
      <use href="#cross" x="43" y="299" />
      <g stroke="#123e27" strokeWidth="1.25">
        <use href="#edgePlate" y="178" fill="#104524" />
        <use href="#plate" y="178" fill="#237341" />
        {[
          [-70, 0],
          [-35, 18],
          [0, 36],
          [35, 18],
          [70, 0],
          [0, 0],
          [-35, -18],
          [35, -18],
          [0, -36],
        ].map(([x, y]) => (
          <use key={x + ',' + y} href="#pin" x={250 + x} y={266 + y} />
        ))}
        <path d="M143 92V253M357 92V253M250 136V303" strokeDasharray="4 5" />
        <g opacity=".85">
          <use href="#edgePlate" y="89" fill="#b6cfae" />
          <use href="#plate" y="89" fill="#d8e9ce" />
        </g>
        {Array.from({ length: 25 }, (_, i) => (
          <circle
            key={i}
            cx={250 + ((i % 5) - Math.floor(i / 5)) * 21}
            cy={174 + ((i % 5) + Math.floor(i / 5) - 4) * 11}
            r="1.25"
            fill="#123e27"
            stroke="none"
          />
        ))}
        <use href="#edgePlate" fill="#efe7d2" />
        <use href="#plate" fill="#fff9eb" />
      </g>
      <path
        fill="#0c4725"
        d="M209 69L225 77V113L209 105ZM228 62L252 50L292 70L275 79L252 67L228 79ZM228 115V98L292 73V96L252 117Z"
      />
    </svg>
  );
}
