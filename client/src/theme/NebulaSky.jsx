import React from 'react';

// The twilight sky: a fixed layer behind the whole app (light theme). The colours are CSS
// (theme/nebula-theme.css); this draws the gold stars, two faint constellations and the golden nova
// star in the top-right. A few stars twinkle slowly; they stay still for reduced motion (CSS).
// It never captures clicks and is hidden from screen readers.
const CONSTELLATIONS = [
  [[1000, 52], [1100, 28], [1200, 76], [1286, 44]],
  [[800, 860], [900, 822], [986, 864]]
];
// [x, y, radius, twinkles] in a 1440 x 900 sky. Many sit in the page margins and gaps (right edge,
// beside the sidebar, the bottom) so they stay visible around the cards.
const STARS = [
  [1000, 52, 2.8, 1], [1100, 28, 2.3, 0], [1200, 76, 2.9, 0], [1286, 44, 2.3, 2],
  [800, 860, 2.6, 0], [900, 822, 2.9, 1], [986, 864, 2.3, 0],
  [600, 40, 2.2, 2], [1386, 800, 2.3, 0], [420, 150, 2, 0], [760, 210, 1.9, 1],
  [1340, 300, 2.1, 0], [1150, 470, 1.8, 2], [520, 520, 1.9, 0], [340, 720, 2.1, 1], [1240, 640, 2, 0],
  [1418, 140, 2.2, 1], [1404, 420, 1.9, 0], [1424, 560, 2.4, 2], [1396, 690, 1.8, 0], [1416, 870, 2.1, 1],
  [282, 180, 1.9, 0], [296, 410, 2.3, 2], [276, 600, 1.8, 0], [300, 840, 2.2, 1],
  [480, 884, 2, 0], [640, 892, 1.8, 2], [1120, 888, 2.2, 0], [1280, 878, 1.9, 1], [360, 92, 1.9, 1]
];

export default function NebulaSky() {
  return (
    <div className="nebula-sky" aria-hidden="true">
      <svg className="nebula-constellations" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" focusable="false">
        <g className="lines">
          {CONSTELLATIONS.map(points => <polyline key={points[0].join()} points={points.map(point => point.join(',')).join(' ')} />)}
        </g>
        <g className="stars">
          {STARS.map(([x, y, r, twinkle]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className={twinkle ? `nebula-twinkle${twinkle === 2 ? ' is-late' : ''}` : undefined} />
          ))}
        </g>
      </svg>
      <div className="nebula-nova"><span className="nebula-nova-core" /></div>
    </div>
  );
}
