import type { SVGProps } from "react";
import type { Sign } from "../../shared/types.ts";

const paths = {
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.8" /></>,
  filter: <><path d="M4 8h9M19 8h1M4 16h1M11 16h9" /><circle cx="16" cy="8" r="2.6" /><circle cx="8" cy="16" r="2.6" /></>,
  back: <path d="M19 12H5m6.5-6.5L5 12l6.5 6.5" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  bin: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10 11v5M14 11v5" />,
  check: <path d="m5 12.5 4.6 4.6L19 7.5" />,
  cart: <><path d="M2.5 4h2.7l2.6 11.5h10.4L20.5 7.5H6" /><circle cx="9" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></>,
  receipt: <path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5" />,
  overview: <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" />,
  orders: <path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5" />,
  tables: <path d="M3.5 9h17M5 9V6h14v3M7 9v10M17 9v10M7 14h10" />,
  menu: <path d="M12 6.5c-2-1.6-4.6-2-8-2v13.5c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V4.5c-3.4 0-6 .4-8 2zM12 6.5V20" />,
  sales: <path d="M4 20h16M6.5 20v-7M12 20V5M17.5 20V9.5" />,
  staff: <><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.4-3.8 2.9-6 6.5-6s6.1 2.2 6.5 6M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14.6c2 .9 3.2 2.7 3.5 5.4" /></>,
  settings: <><path d="M4 6.5h8M18 6.5h2M4 12h2M12 12h8M4 17.5h7M17 17.5h3" /><circle cx="15" cy="6.5" r="2.5" /><circle cx="9" cy="12" r="2.5" /><circle cx="14" cy="17.5" r="2.5" /></>,
  print: <path d="M7 8.5V3.5h10v5M7 17H4V8.5h16V17h-3M7 14h10v6.5H7z" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={3} />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.5-4.2 3.4-6.5 7.5-6.5s7 2.3 7.5 6.5" /></>,
  forward: <path d="m9 5 7 7-7 7" />,
  backward: <path d="m15 5-7 7 7 7" />,
  up: <path d="m6 14.5 6-6 6 6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  turn: <path d="M19 12.5a7 7 0 1 1-2.3-5.2L19.5 10M19.5 4.5V10H14" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={2.6} />,
  camera: <><path d="M3.5 7.5h4l1.5-2.5h6l1.5 2.5h4v12h-17z" /><circle cx="12" cy="13" r="3.5" /></>,
  // How the menu can be shown. The squares fill up on the one that is on.
  pair: <path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" strokeLinejoin="miter" />,
  list: <path d="M4 4.5h3.4v3.4H4zM4 10.3h3.4v3.4H4zM4 16.1h3.4v3.4H4zM11 6.2h9M11 12h9M11 17.8h9" strokeLinejoin="miter" />,
  small: <path d="M4 4h3v3H4zM10.5 4h3v3h-3zM17 4h3v3h-3zM4 10.5h3v3H4zM10.5 10.5h3v3h-3zM17 10.5h3v3h-3zM4 17h3v3H4zM10.5 17h3v3h-3zM17 17h3v3h-3z" strokeLinejoin="miter" strokeWidth={1.5} />,
  star: <path d="m12 3.3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z" />,
} as const;

export function Icon({ name, size = 24, ...rest }: { name: keyof typeof paths; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}
    >
      {paths[name]}
    </svg>
  );
}

/** A white check on a green disc: it went through. */
export function DoneIcon({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="var(--done)" />
      <path d="m7 12.5 3.4 3.4L17 9" stroke="#fff" strokeWidth={2.4} />
    </svg>
  );
}

const signPaths: Record<Sign, React.ReactNode> = {
  // a seedling with two leaves
  vegan: <><path d="M12 20.5v-9" /><path d="M12 12.5C12 8 8.8 5.5 4 5.5c0 4.8 3 7 8 7Z" fill="currentColor" /><path d="M12 10c0-3.9 2.9-6.2 7.5-6.2 0 4.4-2.9 6.2-7.5 6.2Z" fill="currentColor" /></>,
  // one leaf
  vegetarian: <><path d="M5.5 18.5C3.5 9.5 9 4.5 19.5 4.5c.5 10.5-5 15.5-14 14Z" fill="currentColor" stroke="none" /><path d="M4 20 13.5 10.5" /><path d="M7 17 14 10" stroke="var(--ground)" strokeWidth={1.6} /></>,
  // an ear of wheat, struck through
  glutenFree: <><path d="M12 21V8" /><path d="M12 8.5c-1.9-1.4-1.9-4 0-5.5 1.9 1.5 1.9 4.1 0 5.5ZM11.5 13c-2.6.2-4.3-1.4-4.5-4 2.7-.1 4.4 1.3 4.5 4ZM12.5 13c2.6.2 4.3-1.4 4.5-4-2.7-.1-4.4 1.3-4.5 4ZM11.5 18c-2.6.2-4.3-1.4-4.5-4 2.7-.1 4.4 1.3 4.5 4ZM12.5 18c2.6.2 4.3-1.4 4.5-4-2.7-.1-4.4 1.3-4.5 4Z" fill="currentColor" stroke="none" /><path d="M4 4l16 16" stroke="var(--ground)" strokeWidth={5} /><path d="M4 4l16 16" /></>,
  // a chilli
  spicy: <><path d="M15.5 7.5c3 .5 4 3 2.5 6-2.2 4.5-7.5 7-14 6.5 5-1 7-3.5 7.5-7.5.4-3.2 1.7-5.3 4-5Z" fill="currentColor" stroke="none" /><path d="M15.5 7.5c0-2 .8-3.3 2.5-4" /></>,
};

export function SignIcon({ sign, size = 16 }: { sign: Sign; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {signPaths[sign]}
    </svg>
  );
}
