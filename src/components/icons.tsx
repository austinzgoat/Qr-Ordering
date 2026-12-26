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
  vegan: <><path d="M12 20.5v-9" /><path d="M12 12.5C12 8 8.8 5.5 4 5.500c0 4.8 3 7 8 7Z" fill="currentColor" /><path d="M12 10c0-3.9 2.9-6.2 7.5-6.2 0 4.4-2.9 6.2-7.5 6.200Z" fill="currentColor" /></>,
  // one leaf
  vegetarian: <><path d="M5.5 18.500C3.5 9.5 9 4.5 19.5 4.500c.5 10.5-5 15.5-14 14Z" fill="currentColor" stroke="none" /><path d="M4 20 13.5 10.5" /><path d="M7 17 14 10" stroke="var(--ground)" strokeWidth={1.6} /></>,
  // an ear of wheat, struck through
  glutenFree: <><path d="M12 21V8" /><path d="M12 8.500c-1.9-1.4-1.9-4 0-5.5 1.9 1.5 1.9 4.1 0 5.500ZM11.5 13c-2.6.2-4.3-1.4-4.5-4 2.7-.1 4.4 1.3 4.5 4ZM12.5 13c2.6.2 4.3-1.4 4.5-4-2.7-.1-4.4 1.3-4.5 4ZM11.5 18c-2.6.2-4.3-1.4-4.5-4 2.7-.1 4.4 1.3 4.5 4ZM12.5 18c2.6.2 4.3-1.4 4.5-4-2.7-.1-4.4 1.3-4.5 4Z" fill="currentColor" stroke="none" /><path d="M4 4l16 16" stroke="var(--ground)" strokeWidth={5} /><path d="M4 4l16 16" /></>,
  // a chilli
  spicy: <><path d="M15.5 7.500c3 .5 4 3 2.5 6-2.2 4.5-7.5 7-14 6.5 5-1 7-3.5 7.5-7.5.4-3.2 1.7-5.3 4-5Z" fill="currentColor" stroke="none" /><path d="M15.5 7.500c0-2 .8-3.3 2.5-4" /></>,
};

export function SignIcon({ sign, size = 16 }: { sign: Sign; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {signPaths[sign]}
    </svg>
  );
}
