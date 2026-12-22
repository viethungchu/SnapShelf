import { useId } from 'react';

export function BrandMark({ size = 38 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size} height={size}>
        <defs>
          <linearGradient id={`bm-${id}`} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FF8454" />
            <stop offset="0.55" stopColor="#FA5B33" />
            <stop offset="1" stopColor="#E43921" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="46" height="46" rx="13" fill={`url(#bm-${id})`} />
        <rect x="1.7" y="1.7" width="44.6" height="44.6" rx="12.4" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="0.9" />
        <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2">
          <path d="M19.5 9.5h-5.5A4.5 4.5 0 0 0 9.5 14v5.5" />
          <path d="M28.5 9.5h5.5A4.5 4.5 0 0 1 38.5 14v5.5" />
          <path d="M38.5 28.5V34a4.5 4.5 0 0 1-4.5 4.5h-5.5" />
          <path d="M19.5 38.5H14A4.5 4.5 0 0 1 9.5 34v-5.5" />
        </g>
        <circle cx="24" cy="24" r="8" fill="#fff" />
        <circle cx="24" cy="24" r="4" fill="#ED4629" />
        <circle cx="22.5" cy="22.5" r="1.3" fill="#fff" fillOpacity="0.9" />
      </svg>
    </span>
  );
}
