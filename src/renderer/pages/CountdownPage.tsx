import { useEffect, useState } from 'react';
import { parseHash } from '@/lib/router';

export function CountdownPage() {
  const { query } = parseHash();
  const raw = Number(query.get('seconds') ?? '3');
  const seconds = Math.max(1, Math.min(20, Number.isFinite(raw) ? Math.round(raw) : 3));
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);

  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const progress = remaining / seconds;
  const done = remaining <= 0;

  return (
    <div className="countdown-root" data-testid="countdown">
      <div className="countdown-ring">
        <svg viewBox="0 0 100 100" width="92" height="92" aria-hidden="true">
          <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={done ? '#34D399' : '#FA5B33'}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - progress)}
            transform="rotate(-90 50 50)"
            style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.25s ease' }}
          />
        </svg>
        <span className="countdown-number" data-testid="countdown-number">
          {done ? 'Go' : remaining}
        </span>
      </div>
      <div className="countdown-copy">
        <span className="countdown-kicker">SnapShelf</span>
        <strong>{done ? 'Capturing now' : 'Get ready…'}</strong>
        <span className="countdown-sub">
          {done ? 'Hold that pose' : `${seconds}-second delayed capture`}
        </span>
      </div>
    </div>
  );
}
