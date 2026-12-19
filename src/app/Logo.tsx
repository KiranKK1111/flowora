const STRANDS = [
  { id: 'notes', d: 'M112 256 C 220 256, 250 140, 400 140' },
  { id: 'code', d: 'M112 256 H 400' },
  { id: 'board', d: 'M112 256 C 220 256, 250 372, 400 372' },
];

/**
 * The FlowOra mark: one flow splitting into the three experiences. It is
 * drawn inline so it takes its colours from the current theme. With
 * `animated`, the strands draw themselves in and a light keeps travelling
 * along them.
 */
export function Logo({ size = 20, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg className={`logo${animated ? ' is-animated' : ''}`} width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <rect className="logo-tile" x="16" y="16" width="480" height="480" rx="116" />
      <g fill="none" strokeLinecap="round">
        {STRANDS.map((strand) => (
          <path key={strand.id} className={`logo-strand is-${strand.id}`} d={strand.d} pathLength={1} strokeWidth={46} />
        ))}
        {animated &&
          STRANDS.map((strand) => (
            <path key={strand.id} className={`logo-pulse is-${strand.id}`} d={strand.d} pathLength={1} strokeWidth={16} />
          ))}
      </g>
      <circle className="logo-node" cx="112" cy="256" r="34" />
    </svg>
  );
}
