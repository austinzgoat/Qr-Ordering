import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

interface Drag {
  id: string;
  from: number;
  to: number;
  /** How far it is from where it was picked up. */
  by: number;
}

/** So close to the top or the bottom of the screen, the page scrolls along. */
const EDGE = 90;

/**
 * Lets the rows of a list be put in another order: dragged by a handle, or moved with the arrow keys.
 * The new order shows at once. `onMove` says which row a row now stands in front of, and whether that worked.
 */
export function useSortable(ids: string[], onMove: (id: string, before: string | null) => Promise<boolean>) {
  const [wanted, setWanted] = useState<string[]>();
  const [drag, setDrag] = useState<Drag>();
  const rows = useRef(new Map<string, HTMLElement>());
  const held = useRef<{ pointer: number; startY: number; y: number; boxes: { top: number; height: number }[]; frame: number } | undefined>(undefined);
  const known = ids.join();
  // As soon as the server has the new order, or another dish came or went, its list is the right one again.
  useEffect(() => setWanted(undefined), [known]);
  const order = wanted ?? ids;

  const put = async (id: string, to: number) => {
    const next = order.filter((other) => other !== id);
    next.splice(to, 0, id);
    if (next.join() === order.join()) return;
    setWanted(next);
    if (!(await onMove(id, next[to + 1] ?? null))) setWanted(undefined);
  };

  useEffect(() => () => cancelAnimationFrame(held.current?.frame ?? 0), []);

  const follow = () => {
    const now = held.current;
    if (!now) return;
    const past = now.y < EDGE ? now.y - EDGE : now.y > innerHeight - EDGE ? now.y - innerHeight + EDGE : 0;
    if (past) window.scrollBy(0, past / 7);
    setDrag((before) => {
      if (!before) return before;
      const own = now.boxes[before.from]!;
      const least = now.boxes[0]!.top - own.top;
      const last = now.boxes.at(-1)!;
      const by = Math.min(last.top + last.height - own.top - own.height, Math.max(least, now.y + scrollY - now.startY));
      const middle = own.top + own.height / 2 + by;
      // Another row makes room as soon as it is covered about halfway.
      const to = now.boxes.filter((box, index) => index !== before.from && box.top + box.height / 2 < middle + own.height * (index < before.from ? -0.45 : 0.45)).length;
      return by === before.by && to === before.to ? before : { ...before, by, to };
    });
    now.frame = requestAnimationFrame(follow);
  };

  const drop = (keep: boolean) => {
    if (!held.current) return;
    cancelAnimationFrame(held.current.frame);
    held.current = undefined;
    if (drag && keep) void put(drag.id, drag.to);
    setDrag(undefined);
  };

  return {
    order,
    row: (id: string) => {
      const index = order.indexOf(id);
      const size = drag ? held.current?.boxes[drag.from]?.height ?? 0 : 0;
      const shift = !drag ? 0 : id === drag.id ? drag.by : index > drag.from && index <= drag.to ? -size : index < drag.from && index >= drag.to ? size : 0;
      return {
        ref: (element: HTMLElement | null) => void (element ? rows.current.set(id, element) : rows.current.delete(id)),
        "data-dragged": id === drag?.id || undefined, "data-sorting": drag ? "" : undefined,
        style: shift ? ({ transform: `translateY(${shift}px)` } as CSSProperties) : undefined,
      };
    },
    handle: (id: string) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || held.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const boxes = order.map((each) => {
          const box = rows.current.get(each)!.getBoundingClientRect();
          return { top: box.top + scrollY, height: box.height };
        });
        const from = order.indexOf(id);
        held.current = { pointer: event.pointerId, startY: event.clientY + scrollY, y: event.clientY, boxes, frame: 0 };
        setDrag({ id, from, to: from, by: 0 });
        held.current.frame = requestAnimationFrame(follow);
      },
      onPointerMove: (event: PointerEvent) => {
        if (held.current?.pointer === event.pointerId) held.current.y = event.clientY;
      },
      onPointerUp: () => drop(true),
      onPointerCancel: () => drop(false),
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === "Escape") return drop(false);
        const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        const to = order.indexOf(id) + step;
        if (!step || drag) return;
        event.preventDefault();
        if (to >= 0 && to < order.length) void put(id, to);
      },
    }),
  };
}
