export default function AgencyMark() {
  return (
    <svg
      className="agency-mark"
      aria-hidden="true"
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
    >
      {[0, 45, 90, 135].map((angle) => (
        <ellipse
          key={angle}
          cx="18"
          cy="18"
          rx="7.3"
          ry="16"
          transform={'rotate(' + angle + ' 18 18)'}
        />
      ))}
    </svg>
  );
}
