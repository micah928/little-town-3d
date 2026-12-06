import type { JSX } from "react";

export type NavIconName =
  | "city"
  | "building"
  | "resident"
  | "coin"
  | "boat"
  | "flag"
  | "weather"
  | "garden"
  | "chart"
  | "menu"
  | "panel"
  | "eye";

const PATHS: Record<NavIconName, JSX.Element> = {
  city: (
    <>
      <path d="M3 19h18M5 19V9l4-2v12M11 19V5l4-2v16M17 19v-7l3-1.5V19" />
    </>
  ),
  building: (
    <>
      <path d="M4 19h16M6 19V7l6-3 6 3v12M10 19v-5h4v5M9 9h.01M12 9h.01M15 9h.01" />
    </>
  ),
  resident: (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" />
    </>
  ),
  coin: (
    <>
      <ellipse cx="12" cy="7" rx="7" ry="3" />
      <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
    </>
  ),
  boat: (
    <>
      <path d="M3 15h18l-2.5 4h-13L3 15ZM6 15V8h12v7M12 8V4" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4M6 5h11l-2 3.5L17 12H6" />
    </>
  ),
  weather: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M9 3v1.5M9 13.5V15M3 9h1.5M13.5 9H15M4.6 4.6l1 1M12.4 12.4l1 1M13.4 4.6l-1 1M5.6 12.4l-1 1M7 18h10a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1" />
    </>
  ),
  garden: (
    <>
      <path d="M12 21V9M12 12c-3 0-5-2-5-5 3 0 5 2 5 5ZM12 14c3 0 5-2 5-5-3 0-5 2-5 5ZM5 21h14" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V4M4 20h16M8 17v-5M12 17V8M16 17v-3M20 17v-7" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  panel: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
};

/** One 16 px line icon set; stroke colour follows the button's currentColor. */
export function NavIcon({ name, size = 16 }: { name: string; size?: number }) {
  const path = PATHS[(name as NavIconName) in PATHS ? (name as NavIconName) : "city"];
  return (
    <svg
      className="nav-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}
