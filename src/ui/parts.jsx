// Мелкие детали интерфейса: ползунок, дуговой индикатор, значки.

/** Slider — ползунок с подписью сверху и значением справа. */
export function Slider({ label, value, min, max, step = 1, onChange, format = (v) => v, hint, auto = false }) {
  return (
    <label className={`slider${auto ? ' is-auto' : ''}`} title={hint}>
      <span className="slider-label">{label}{auto && <i> · авто</i>}</span>
      <span className="slider-row" style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }}>
        <input type="range" min={min} max={max} step={step} value={value} aria-label={hint ?? label} onChange={(e) => onChange(Number(e.target.value))} />
        <output>{format(value)}</output>
      </span>
    </label>
  );
}

/** Arc — дуга-индикатор от 0 до 1. sweep — угол дуги в градусах, разрыв смотрит вниз. */
export function Arc({ value, size = 150, sweep = 270, stroke = 5, id, children, arcRef }) {
  const r = 50 - stroke;
  const start = 90 + (360 - sweep) / 2;
  const pt = (deg) => [50 + r * Math.cos((deg * Math.PI) / 180), 50 + r * Math.sin((deg * Math.PI) / 180)];
  const [x0, y0] = pt(start);
  const [x1, y1] = pt(start + sweep);
  const d = `M${x0} ${y0}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  const len = (Math.PI * 2 * r * sweep) / 360;
  return (
    <div className="arc" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b98cf0" />
            <stop offset="0.55" stopColor="#f08fb0" />
            <stop offset="1" stopColor="#f6c4a2" />
          </linearGradient>
        </defs>
        <path d={d} className="arc-track" strokeWidth={stroke * 0.4} />
        <path ref={arcRef} d={d} stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(1, Math.max(0, value)))} data-len={len} />
      </svg>
      <div className="arc-body">{children}</div>
    </div>
  );
}

/** Значки в духе макета: тонкие линии, один размер. */
export function Icon({ name }) {
  const paths = {
    kmeans: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" /></>,
    gmm: <><path d="M3 9c3-3 6 3 9 0s6 3 9 0" /><path d="M3 15c3-3 6 3 9 0s6 3 9 0" /></>,
    dbscan: <>{[[7, 7], [15, 6], [11, 12], [6, 16], [16, 16]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" fill="currentColor" stroke="none" />)}</>,
    blobs: <>{[[8, 9], [16, 8], [12, 16]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.6" fill="currentColor" stroke="none" />)}</>,
    aniso: <><path d="M5 15L13 7" strokeWidth="3" strokeLinecap="round" /><path d="M11 18L19 10" strokeWidth="3" strokeLinecap="round" /></>,
    moons: <><path d="M5 12a6 6 0 0 1 12 0" /><path d="M9 13a6 6 0 0 0 12 0" /></>,
    circles: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></>,
    play: <path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none" />,
    stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none" />,
    auto: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
    keys: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M9 6v7M15 6v7" /></>,
    help: <><circle cx="12" cy="12" r="8" /><path d="M9.8 9.6a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.8M12 16.6v.1" /></>,
    grid: <>{[6, 12, 18].flatMap((x) => [6, 12, 18].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.7" fill="currentColor" stroke="none" />))}</>,
    wave: <path d="M3 12c2.5-7 5.5-7 9 0s6.5 7 9 0" />,
    note: <path d="M4 15c2 3 4 3 5 0l2-7c1-3 3-3 5 0" />,
    dots: <>{[[7, 8], [16, 7], [12, 13], [7, 17], [17, 16]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" fill="currentColor" stroke="none" />)}</>,
  };
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
