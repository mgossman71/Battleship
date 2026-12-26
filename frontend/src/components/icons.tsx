import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 18, p: P) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, ...p,
});

export const Icon = {
  anchor: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="12" cy="5" r="2.2" /><path d="M12 7.2V21M5 12H2a10 10 0 0 0 20 0h-3M8 10h8" /></svg>),
  radar: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 12 18.5 5.5" /><circle cx="15.5" cy="9" r="1" fill="currentColor" /></svg>),
  crosshair: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="12" cy="12" r="8" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></svg>),
  shield: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /></svg>),
  flag: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>),
  star: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" /></svg>),
  bolt: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>),
  burst: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="m12 2 2 6 6-3-3 6 6 2-6 2 3 6-6-3-2 6-2-6-6 3 3-6-6-2 6-2-3-6 6 3z" /></svg>),
  medal: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M8 2h8l-2 6h-4zM7 2l3 6M17 2l-3 6" /><circle cx="12" cy="15" r="6" /><path d="m12 12 1 2h2l-1.5 1.5.5 2-2-1-2 1 .5-2L9 14h2z" /></svg>),
  ship: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M3 15h18l-2.5 4.5H5.5z" /><path d="M6 15v-3h12v3M9 12V8h5v4M11 8V4" /></svg>),
  users: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 4 6" /></svg>),
  user: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>),
  logout: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></svg>),
  volume: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>),
  mute: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6" /></svg>),
  film: ({ size, ...p }: P) => (<svg {...base(size, p)}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></svg>),
  cube: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="m12 2 9 5v10l-9 5-9-5V7z" /><path d="m3 7 9 5 9-5M12 12v10" /></svg>),
  grid: ({ size, ...p }: P) => (<svg {...base(size, p)}><rect x="3" y="3" width="18" height="18" rx="1" /><path d="M9 3v18M15 3v18M3 9h18M3 15h18" /></svg>),
  plane: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M12 2c1 0 1.5 1 1.5 2.5V9l8 4.5v2l-8-2.5v5l2.5 2V22L12 21l-4 1v-2l2.5-2v-5l-8 2.5v-2l8-4.5V4.5C10.5 3 11 2 12 2z" /></svg>),
  sonar: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="12" cy="12" r="1.5" fill="currentColor" /><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" /></svg>),
  bomb: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="11" cy="14" r="7" /><path d="m15.5 9.5 2-2M17 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" /></svg>),
  settings: ({ size, ...p }: P) => (<svg {...base(size, p)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>),
  trophy: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M9 21h6M12 14v7" /></svg>),
  history: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" /></svg>),
  chat: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M4 5h16v11H9l-5 4z" /></svg>),
  close: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M6 6l12 12M18 6 6 18" /></svg>),
  rotate: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" /></svg>),
  shuffle: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M3 6h4l10 12h4M3 18h4l3-3.6M14 9.6 17 6h4M18 3l3 3-3 3M18 15l3 3-3 3" /></svg>),
  check: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="m4 12 5 5L20 6" /></svg>),
  link: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></svg>),
  copy: ({ size, ...p }: P) => (<svg {...base(size, p)}><rect x="8" y="8" width="12" height="12" rx="1.5" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>),
  menu: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M4 6h16M4 12h16M4 18h16" /></svg>),
  play: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M7 4v16l13-8z" fill="currentColor" /></svg>),
  back: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M15 5l-7 7 7 7" /></svg>),
  next: ({ size, ...p }: P) => (<svg {...base(size, p)}><path d="M9 5l7 7-7 7" /></svg>),
  cpu: ({ size, ...p }: P) => (<svg {...base(size, p)}><rect x="6" y="6" width="12" height="12" rx="1.5" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></svg>),
};

/** Unit insignia: a radar scope inside a brass ring. */
export function Crest({ size = 34, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className}>
      <defs>
        <radialGradient id="crest-g" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#123a24" />
          <stop offset="100%" stopColor="#03120a" />
        </radialGradient>
        <linearGradient id="crest-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e6c777" />
          <stop offset="100%" stopColor="#94742c" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="url(#crest-g)" stroke="url(#crest-b)" strokeWidth="4" />
      <circle cx="32" cy="32" r="18" fill="none" stroke="#5cff9d" strokeOpacity=".35" />
      <circle cx="32" cy="32" r="9" fill="none" stroke="#5cff9d" strokeOpacity=".35" />
      <path d="M32 32 L32 5 A27 27 0 0 1 55 18 Z" fill="#5cff9d" opacity=".35" />
      <path d="M14 40h36l-4 6H18z" fill="#c3c4bb" />
      <path d="M22 40v-4h18v4M27 36v-5h6v5M30 31v-5" stroke="#c3c4bb" strokeWidth="2" />
      <circle cx="43" cy="22" r="2.6" fill="#e0533f" />
    </svg>
  );
}
