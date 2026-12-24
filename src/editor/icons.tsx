import type { SVGProps } from "react";

const base = (p: SVGProps<SVGSVGElement>) => ({
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  ...p,
});

type P = SVGProps<SVGSVGElement>;

export const I = {
  cursor: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 3.5l13 6.2-5.6 1.6-2.2 5.4z" />
    </svg>
  ),
  frame: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1.5" />
    </svg>
  ),
  square: (p: P) => (
    <svg {...base(p)}>
      <rect x="4.5" y="4.5" width="15" height="15" rx="2" />
    </svg>
  ),
  cube: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    </svg>
  ),
  text: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 5h14M12 5v14" />
    </svg>
  ),
  tag: (p: P) => (
    <svg {...base(p)}>
      <path d="M3.5 12.5V4.5a1 1 0 011-1h8l8 8-9 9z" />
      <circle cx="8" cy="8" r="1.4" />
    </svg>
  ),
  image: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M20.5 16l-5-5-8 8.5" />
      <path d="M17.5 2.5v4M15.5 4.5h4" />
    </svg>
  ),
  comment: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 20a8 8 0 10-7-4.2L4 20l4.2-1A8 8 0 0012 20z" />
      <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" strokeWidth={2.4} />
    </svg>
  ),
  play: (p: P) => (
    <svg {...base(p)}>
      <path d="M7 4.5v15l12-7.5z" />
    </svg>
  ),
  stop: (p: P) => (
    <svg {...base(p)}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  ),
  menu: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  ),
  sidebar: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9 4.5v15" />
    </svg>
  ),
  plus: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  clock: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  ),
  enter: (p: P) => (
    <svg {...base(p)}>
      <path d="M19 5v7a2 2 0 01-2 2H6M9.5 10.5L6 14l3.5 3.5" />
    </svg>
  ),
  bot: (p: P) => (
    <svg {...base(p)}>
      <rect x="4.5" y="7.5" width="15" height="11" rx="3" />
      <path d="M12 4v3.5M9.5 12.5h.01M14.5 12.5h.01M2.5 12v2.5M21.5 12v2.5" strokeWidth={1.8} />
    </svg>
  ),
  plug: (p: P) => (
    <svg {...base(p)}>
      <path d="M9 3.5v4M15 3.5v4M6.5 7.5h11V11a5.5 5.5 0 01-11 0zM12 16.5v4" />
    </svg>
  ),
  chevronRight: (p: P) => (
    <svg {...base(p)}>
      <path d="M9.5 6l6 6-6 6" />
    </svg>
  ),
  chevronDown: (p: P) => (
    <svg {...base(p)}>
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  ),
  eye: (p: P) => (
    <svg {...base(p)}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  ),
  eyeOff: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 4l16 16M10 6a9 9 0 0111.5 6 13 13 0 01-2.6 3.4M6.5 7.6A13 13 0 002.5 12S6 18.5 12 18.5a9 9 0 004-.9" />
    </svg>
  ),
  trash: (p: P) => (
    <svg {...base(p)}>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
    </svg>
  ),
  copy: (p: P) => (
    <svg {...base(p)}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5v-3a1 1 0 00-1-1h-9a1 1 0 00-1 1v9a1 1 0 001 1h3" />
    </svg>
  ),
  light: (p: P) => (
    <svg {...base(p)}>
      <path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z" />
    </svg>
  ),
  folder: (p: P) => (
    <svg {...base(p)}>
      <path d="M3.5 7a1.5 1.5 0 011.5-1.5h4.5l2 2.5H19a1.5 1.5 0 011.5 1.5v8A1.5 1.5 0 0119 18.5H5A1.5 1.5 0 013.5 17z" />
    </svg>
  ),
  x: (p: P) => (
    <svg {...base(p)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  undo: (p: P) => (
    <svg {...base(p)}>
      <path d="M9 14L4.5 9.5 9 5M4.5 9.5H15a4.5 4.5 0 010 9h-3" />
    </svg>
  ),
  redo: (p: P) => (
    <svg {...base(p)}>
      <path d="M15 14l4.5-4.5L15 5M19.5 9.5H9a4.5 4.5 0 000 9h3" />
    </svg>
  ),
  clip: (p: P) => (
    <svg {...base(p)}>
      <path d="M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1l8.1-8.1a3.3 3.3 0 014.7 4.7l-8 8a1.7 1.7 0 01-2.4-2.4l7.3-7.3" />
    </svg>
  ),
  sliders: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  ),
  layers: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 4l8 4.5-8 4.5-8-4.5z" />
      <path d="M4 12.5l8 4.5 8-4.5M4 16.5l8 4.5 8-4.5" />
    </svg>
  ),
  sparkle: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9zM18.5 16l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  ),
};

export const Logo = (p: P) => (
  <svg width={22} height={22} viewBox="0 0 24 24" {...p}>
    <defs>
      <linearGradient id="fl" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#8b6cff" />
        <stop offset="1" stopColor="#ff8fd0" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="20" height="20" rx="7" fill="url(#fl)" />
    <circle cx="9.2" cy="11" r="1.6" fill="#fff" />
    <circle cx="14.8" cy="11" r="1.6" fill="#fff" />
    <path d="M9 15c1.6 1.2 4.4 1.2 6 0" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  </svg>
);
