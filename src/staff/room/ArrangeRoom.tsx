import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from "react";
import {
  isInWall, LEAST_THING, MOST_SEATS, type Place, type Plan, type Room, ROOM_LIMITS, settlePlace, settlePlan, settleThing, starterPlan, TABLE_SHAPES, type Thing, THING_KINDS,
  type ThingKind, turnPlan, turnPlanBack, USUAL_SIZE,
} from "../../../shared/floor.ts";
import type { StaffTable } from "../../../shared/staff.ts";
import { Icon } from "../../components/icons.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { Button, Input, Page } from "../parts/ui.tsx";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import { EDGE, hasName, shapeNames, TableDrawing, TableSpot, thingNames, ThingSpot, Walls } from "./drawings.tsx";
import { planOf, turns, useNarrow } from "./FloorPlan.tsx";
import styles from "./room.module.css";

type Chosen = { what: "table" | "thing"; id: string };
type Guide = { way: "down" | "across"; at: number };
/** This close to the middle of another table, a table lines up with it. */
const CLOSE = 1.6;

/** These follow the walls, so they are only turned by a quarter. */
const isBuiltIn = (shape: Place["shape"]) => shape === "booth" || shape === "corner" || shape === "bar";

/** The owner puts every table and everything else where it really stands. Nothing changes for others until it is saved. */
export function ArrangeRoom({ tables, room: saved, onClose }: { tables: StaffTable[]; room: Room; onClose: () => void }) {
  const t = useT();
  const { s } = useI18n();
  const { run } = useStaff();
  const narrow = useNarrow();
  // The way it is seen at the start is kept, also when a phone is turned halfway.
  const [turned] = useState(() => turns(saved, narrow));
  const [plan, setPlan] = useState<Plan>(() => (turned ? turnPlan(planOf(tables, saved)) : planOf(tables, saved)));
  const [chosen, setChosen] = useState<Chosen>();
  const [held, setHeld] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [busy, setBusy] = useState(false);
  const floor = useRef<HTMLDivElement>(null);
  const grip = useRef<{ x: number; y: number; resize: boolean } | undefined>(undefined);
  const { room, places } = plan;
  const names = thingNames(t);
  const shown = tables.filter(({ id }) => places[id]);
  const table = chosen?.what === "table" ? shown.find(({ id }) => id === chosen.id) : undefined;
  const thing = chosen?.what === "thing" ? room.things.find(({ id }) => id === chosen.id) : undefined;

  const setPlace = (id: string, change: Partial<Place>) => setPlan((now) => ({ ...now, places: { ...now.places, [id]: settlePlace({ ...now.places[id]!, ...change }, now.room) } }));
  const setThing = (id: string, change: Partial<Thing>) => setPlan((now) => ({
    ...now, room: { ...now.room, things: now.room.things.map((each) => (each.id === id ? settleThing({ ...each, ...change }, now.room) : each)) },
  }));
  const setSize = (size: Partial<Pick<Room, "width" | "height">>) => setPlan((now) => {
    const next = { ...now.room, ...size };
    // What is in the right or the bottom wall stays in it.
    const things = now.room.things.map((each) => (isInWall(each.kind)
      ? { ...each, x: each.x === now.room.width ? next.width : each.x, y: each.y === now.room.height ? next.height : each.y } : each));
    return settlePlan({ ...now, room: { ...next, things } });
  });
  const move = (item: Chosen, x: number, y: number) => (item.what === "table" ? setPlace(item.id, { x, y }) : setThing(item.id, { x, y }));
  const spotOf = ({ what, id }: Chosen) => (what === "table" ? places[id]! : room.things.find((each) => each.id === id)!);

  const pointAt = (event: PointerEvent) => {
    const box = floor.current!.getBoundingClientRect();
    const unit = box.width / (room.width + EDGE * 2);
    return { x: (event.clientX - box.left) / unit - EDGE, y: (event.clientY - box.top) / unit - EDGE };
  };

  /** Everything that can be picked up answers to the pointer and to the arrow keys. */
  const pickable = (item: Chosen) => ({
    "data-chosen": (chosen?.what === item.what && chosen.id === item.id) || undefined,
    "data-held": (held && chosen?.what === item.what && chosen.id === item.id) || undefined,
    "aria-pressed": chosen?.what === item.what && chosen.id === item.id,
    onFocus: () => setChosen(item),
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const point = pointAt(event);
      const spot = spotOf(item);
      grip.current = { x: point.x - spot.x, y: point.y - spot.y, resize: (event.target as HTMLElement).dataset.handle !== undefined };
      setChosen(item);
      setHeld(true);
    },
    onPointerMove: (event: PointerEvent) => {
      if (!grip.current || !held) return;
      const point = pointAt(event);
      if (grip.current.resize) {
        const each = spotOf(item) as Thing;
        const [left, top] = [each.x - each.width / 2, each.y - each.height / 2];
        const width = Math.min(room.width - left, Math.max(LEAST_THING, Math.round(point.x - left)));
        const height = Math.min(room.height - top, Math.max(LEAST_THING, each.kind === "plant" ? width : Math.round(point.y - top)));
        return setThing(item.id, { width, height, x: left + width / 2, y: top + height / 2 });
      }
      let [x, y] = [Math.round(point.x - grip.current.x), Math.round(point.y - grip.current.y)];
      const lines: Guide[] = [];
      if (item.what === "table") {
        const others = Object.entries(places).filter(([id]) => id !== item.id).map(([, place]) => place);
        const beside = others.find((other) => Math.abs(other.x - x) < CLOSE);
        const level = others.find((other) => Math.abs(other.y - y) < CLOSE);
        if (beside) lines.push({ way: "down", at: (x = beside.x) });
        if (level) lines.push({ way: "across", at: (y = level.y) });
      }
      setGuides(lines);
      move(item, x, y);
    },
    onPointerUp: () => letGo(),
    onPointerCancel: () => letGo(),
    onKeyDown: (event: KeyboardEvent) => {
      const by = event.shiftKey ? 10 : 1;
      const step = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, [number, number]>)[event.key];
      if (step) {
        event.preventDefault();
        const spot = spotOf(item);
        move(item, spot.x + step[0], spot.y + step[1]);
      } else if (item.what === "thing" && (event.key === "Delete" || event.key === "Backspace")) remove(item.id);
    },
  });
  const letGo = () => {
    grip.current = undefined;
    setHeld(false);
    setGuides([]);
  };

  const add = (kind: ThingKind) => {
    const id = `s${Date.now()}`;
    const same = room.things.filter((each) => each.kind === kind).length;
    const spot = { x: room.width / 2 + same * 4, y: isInWall(kind) ? room.height : room.height / 2 + same * 4 };
    setPlan((now) => ({ ...now, room: { ...now.room, things: [...now.room.things, settleThing({ id, kind, ...spot, ...USUAL_SIZE[kind] }, now.room)] } }));
    setChosen({ what: "thing", id });
  };
  const remove = (id: string) => {
    setPlan((now) => ({ ...now, room: { ...now.room, things: now.room.things.filter((each) => each.id !== id) } }));
    setChosen(undefined);
  };
  const startAgain = () => {
    const plain = starterPlan(tables);
    setPlan(turned ? turnPlan(plain) : plain);
    setChosen(undefined);
  };
  const save = async () => {
    setBusy(true);
    const done = await run(() => ask("PUT", "/room", turned ? turnPlanBack(plan) : plan), t("Floor plan saved"));
    setBusy(false);
    if (done) onClose();
  };
  const metres = (value: number) => `${(value / 10).toFixed(1)} m`;

  return (
    <Page
      title={t("Change the floor plan")} note={t("Drag everything to where it really stands.")}
      actions={<><Button onClick={onClose}>{t("Cancel")}</Button><Button kind="main" busy={busy} onClick={() => void save()}>{t("Save")}</Button></>}
    >
      <div className={styles.arrange}>
        <Walls room={room} grid role="group" aria-label={t("Floor plan")} ref={floor} onPointerDown={(event) => event.target === event.currentTarget && setChosen(undefined)}>
          {room.things.map((each) => (
            <ThingSpot key={each.id} thing={each} room={room} name={names[each.kind]} aria-label={each.name || names[each.kind]} {...pickable({ what: "thing", id: each.id })}>
              {each === thing && !isInWall(each.kind) && <span className={styles.handle} data-handle="" />}
            </ThingSpot>
          ))}
          {shown.map(({ id, label }) => <TableSpot key={id} place={places[id]!} label={label} taken={0} data-fixed="" aria-label={s.table(label)} {...pickable({ what: "table", id })} />)}
          {guides.map(({ way, at }) => <span key={way} className={styles.guide} data-way={way} style={{ "--x": at + EDGE, "--y": at + EDGE } as CSSProperties} />)}
        </Walls>

        <div className={styles.panel}>
          {table && (
            <section aria-label={s.table(table.label)}>
              <h2>{s.table(table.label)}</h2>
              <div className={styles.shapes} role="group" aria-label={t("Shape")}>
                {TABLE_SHAPES.map((shape) => (
                  <button key={shape} type="button" aria-pressed={places[table.id]!.shape === shape} onClick={() => setPlace(table.id, { shape })}>
                    <TableDrawing place={{ shape, seats: shape === "bar" ? 3 : 4, turn: 0 }} />{shapeNames(t)[shape]}
                  </button>
                ))}
              </div>
              <Count label={t("Seats")} value={places[table.id]!.seats} least={1} most={MOST_SEATS} onValue={(seats) => setPlace(table.id, { seats })} />
              <Button onClick={() => setPlace(table.id, { turn: (places[table.id]!.turn + (isBuiltIn(places[table.id]!.shape) ? 90 : 45)) % 360 })}><Icon name="turn" size={18} />{t("Turn")}</Button>
            </section>
          )}
          {thing && (
            <section aria-label={thing.name || names[thing.kind]}>
              <h2>{names[thing.kind]}</h2>
              {hasName(thing.kind) && <Input label={t("Name on the drawing")} value={thing.name ?? ""} placeholder={names[thing.kind]} maxLength={24} onValue={(name) => setThing(thing.id, { name: name || undefined })} />}
              <Count label={isInWall(thing.kind) || thing.kind === "plant" ? t("Size") : t("Width")} show={metres} value={thing.width} step={5} least={isInWall(thing.kind) ? 6 : LEAST_THING} most={room.width}
                onValue={(width) => setThing(thing.id, { width, ...(thing.kind === "plant" && { height: width }) })} />
              {!isInWall(thing.kind) && thing.kind !== "plant" && <Count label={t("Depth")} show={metres} value={thing.height} step={5} least={LEAST_THING} most={room.height} onValue={(height) => setThing(thing.id, { height })} />}
              <div className={styles.both}>
                {!isInWall(thing.kind) && thing.kind !== "plant" && <Button onClick={() => setThing(thing.id, { width: thing.height, height: thing.width })}><Icon name="turn" size={18} />{t("Turn")}</Button>}
                <Button kind="danger" onClick={() => remove(thing.id)}>{t("Remove")}</Button>
              </div>
            </section>
          )}
          {!table && !thing && <section><p>{t("Tap a table to change its shape and how many seats it has.")}</p></section>}
          <section>
            <h2>{t("Add to the room")}</h2>
            <div className={styles.pieces}>
              {THING_KINDS.map((kind) => <Button key={kind} small onClick={() => add(kind)}>{names[kind]}</Button>)}
            </div>
          </section>
          <section>
            <h2>{t("Size of the room")}</h2>
            <Count label={t("Width")} show={metres} value={room.width} step={10} least={ROOM_LIMITS.least} most={ROOM_LIMITS.most} onValue={(width) => setSize({ width })} />
            <Count label={t("Depth")} show={metres} value={room.height} step={10} least={ROOM_LIMITS.least} most={ROOM_LIMITS.most} onValue={(height) => setSize({ height })} />
            <Button onClick={startAgain}>{t("Start again")}</Button>
          </section>
        </div>
      </div>
    </Page>
  );
}

function Count({ label, value, onValue, least, most, step = 1, show = String }: {
  label: ReactNode; value: number; onValue: (value: number) => void; least: number; most: number; step?: number; show?: (value: number) => string;
}) {
  const t = useT();
  return (
    <div className={styles.count} role="group" aria-label={typeof label === "string" ? label : undefined}>
      <span>{label}</span>
      <span>
        <button type="button" disabled={value <= least} aria-label={t("Decrease")} onClick={() => onValue(Math.max(least, value - step))}><Icon name="minus" size={18} /></button>
        <output>{show(value)}</output>
        <button type="button" disabled={value >= most} aria-label={t("Increase")} onClick={() => onValue(Math.min(most, value + step))}><Icon name="plus" size={18} /></button>
      </span>
    </div>
  );
}
