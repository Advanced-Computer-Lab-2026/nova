import React from 'react';

// The twilight sky: a fixed layer behind the whole app (light theme). The colours are CSS
// (theme/nebula-theme.css); this draws a few small 4-point sparkle stars (gold, a few soft white) in
// three sizes, placed at the page edges and margins where no text sits, plus one faint constellation
// in the bottom-right. A few twinkle slowly (still for reduced motion, CSS). The nova star itself is in
// the dashboard greeting photo. It never captures clicks and is hidden from screen readers.
const SPARKLE = 'M10 0 C10.9 6.2 13.8 9.1 20 10 C13.8 10.9 10.9 13.8 10 20 C9.1 13.8 6.2 10.9 0 10 C6.2 9.1 9.1 6.2 10 0 Z';
const SIDE = 'calc(var(--nova-sidebar-width, 256px) + 10px)';

// Position, size in px (6, 10 or 14), soft white or gold, twinkles; "side" = the margin beside the sidebar.
const SPARKLES = [
  { top: '16%', right: '1.2%', size: 10, twinkle: true },
  { top: '34%', right: '.8%', size: 6, white: true },
  { top: '52%', right: '1.4%', size: 14 },
  { top: '70%', right: '.9%', size: 6, twinkle: true },
  { top: '26%', left: SIDE, size: 6, side: true },
  { top: '48%', left: SIDE, size: 10, white: true, twinkle: true, side: true },
  { top: '72%', left: SIDE, size: 14, side: true },
  { top: '92%', left: SIDE, size: 6, side: true },
  { bottom: '1.2%', left: '36%', size: 10, twinkle: true },
  { bottom: '1.6%', left: '52%', size: 6, white: true },
  { bottom: '1%', left: '66%', size: 6 }
];
// The constellation: [x, y, size, twinkles] in a 150 x 56 box at the bottom-right.
const CONSTELLATION = [[8, 40, 10, false], [60, 14, 6, false], [104, 44, 14, true], [142, 20, 6, false]];

function sparkleClass({ white, twinkle, side }) {
  return ['nebula-sparkle', white && 'is-white', twinkle && 'nebula-twinkle', side && 'is-side'].filter(Boolean).join(' ');
}

export default function NebulaSky() {
  return (
    <div className="nebula-sky" aria-hidden="true">
      {SPARKLES.map(({ size, white, twinkle, side, ...position }) => (
        <svg key={Object.values(position).join()} className={sparkleClass({ white, twinkle, side })} style={{ ...position, width: size, height: size }} viewBox="0 0 20 20" focusable="false">
          <path d={SPARKLE} />
        </svg>
      ))}
      <svg className="nebula-constellation" viewBox="0 0 150 56" focusable="false">
        <polyline className="lines" points={CONSTELLATION.map(([x, y]) => `${x},${y}`).join(' ')} />
        {CONSTELLATION.map(([x, y, size, twinkle]) => (
          <path key={`${x}-${y}`} className={twinkle ? 'nebula-twinkle' : undefined} d={SPARKLE} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 20})`} />
        ))}
      </svg>
    </div>
  );
}
