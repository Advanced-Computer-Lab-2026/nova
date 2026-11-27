import React from 'react';

// The twilight sky: a fixed layer behind the whole app (light theme). The colours are CSS
// (theme/nebula-theme.css); this draws the gold stars, two faint constellations and the golden nova
// star in the top-right. A few stars twinkle slowly; they stay still for reduced motion (CSS).
// It never captures clicks and is hidden from screen readers.
const CONSTELLATIONS = [
  [[1000, 52], [1100, 28], [1200, 76], [1286, 44]],
  [[800, 860], [900, 822], [986, 864]]
];
// [x, y, radius, twinkles] in a 1440 x 900 sky.
const STARS = [
  [1000, 52, 2.3, 1], [1100, 28, 1.9, 0], [1200, 76, 2.4, 0], [1286, 44, 1.9, 2],
  [800, 860, 2.1, 0], [900, 822, 2.4, 1], [986, 864, 1.9, 0],
  [600, 40, 1.7, 2], [1386, 800, 1.8, 0], [420, 150, 1.5, 0], [760, 210, 1.4, 1],
  [1340, 300, 1.6, 0], [1150, 470, 1.3, 2], [520, 520, 1.4, 0], [340, 720, 1.6, 1], [1240, 640, 1.5, 0]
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
