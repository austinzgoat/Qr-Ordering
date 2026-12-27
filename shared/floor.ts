/**
 * The restaurant seen from above. One unit is 10 cm, counted from the top left corner inside the walls.
 * Everything is placed by its middle.
 */
export const TABLE_SHAPES = ["round", "square", "long"] as const;
export type TableShape = (typeof TABLE_SHAPES)[number];

export interface Place {
  x: number;
  y: number;
  shape: TableShape;
  seats: number;
  /** In degrees, clockwise. */
  turn: number;
}

export const THING_KINDS = ["kitchen", "counter", "toilets", "stairs", "area", "wall", "door", "window", "plant"] as const;
export type ThingKind = (typeof THING_KINDS)[number];

/** What stands in the room besides the tables. */
export interface Thing {
  id: string;
  kind: ThingKind;
  x: number;
  y: number;
  /** For a door or a window, which always sit in an outer wall: how much of the wall it takes. */
  width: number;
  height: number;
  /** What the restaurant calls it. Left out, it goes by its usual name. */
  name?: string;
}

export interface Room {
  width: number;
  height: number;
  things: Thing[];
}

export interface Plan {
  room: Room;
  /** By the id of the table. */
  places: Record<string, Place>;
}

export interface Size {
  width: number;
  height: number;
}

export const ROOM_LIMITS = { least: 40, most: 400 } as const;
export const MOST_SEATS = 16;
export const LEAST_THING = 1.5;

export const USUAL_SIZE: Record<ThingKind, Size> = {
  kitchen: { width: 44, height: 15 }, counter: { width: 30, height: 6 }, toilets: { width: 20, height: 15 }, stairs: { width: 22, height: 10 },
  area: { width: 40, height: 30 }, wall: { width: 30, height: 1.5 }, door: { width: 11, height: 1.5 }, window: { width: 24, height: 1.5 }, plant: { width: 6, height: 6 },
};

export const isInWall = (kind: ThingKind) => kind === "door" || kind === "window";
/** Tables can stand on it. */
const isFlat = (kind: ThingKind) => kind === "area" || isInWall(kind);

/** Room for a chair around the edge of a table. */
const CHAIR = 4.4;

/** The top of the table, before it is turned. Big enough for everyone who sits at it. */
export function topOf({ shape, seats }: Pick<Place, "shape" | "seats">): Size {
  if (shape === "round") {
    const across = seats <= 2 ? 8 : Math.max(10, Math.round(2.3 * seats - 1.8));
    return { width: across, height: across };
  }
  if (shape === "square") {
    const side = seats <= 2 ? 8 : seats <= 4 ? 10 : Math.ceil(seats / 4) * 6.5 + 2;
    return { width: side, height: side };
  }
  return { width: Math.max(14, Math.floor(seats / 2) * 6.2 + 1.5), height: 9 };
}

export interface Chair {
  /** From the middle of the table. */
  x: number;
  y: number;
  /** Where its back points, as a step of one unit away from the table. */
  away: { x: number; y: number };
}

/** Where the chairs stand, before the table is turned. */
export function chairsOf(place: Pick<Place, "shape" | "seats">): Chair[] {
  const { shape, seats } = place;
  const { width, height } = topOf(place);
  const out = 1.7;
  if (shape === "round") {
    return Array.from({ length: seats }, (_, index) => {
      const angle = (index / seats) * 2 * Math.PI - Math.PI / 2;
      const away = { x: Math.cos(angle), y: Math.sin(angle) };
      return { x: away.x * (width / 2 + out), y: away.y * (width / 2 + out), away };
    });
  }
  const sides = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];
  // At a long table people face each other. Only someone left over sits at its end.
  const at = shape === "long" ? [Math.floor(seats / 2), Math.floor(seats / 2), seats % 2, 0]
    : sides.map((_, side) => Math.floor(seats / 4) + (side < seats % 4 ? 1 : 0));
  return sides.flatMap((away, side) => Array.from({ length: at[side]! }, (_, index) => {
    const along = ((index + 0.5) / at[side]! - 0.5) * (away.x ? height : width);
    return { x: away.x ? away.x * (width / 2 + out) : along, y: away.y ? away.y * (height / 2 + out) : along, away };
  }));
}

/** What the table and its chairs take up in the room. */
export function spaceOf(place: Pick<Place, "shape" | "seats" | "turn">): Size {
  const top = topOf(place);
  // Nobody sits at the ends of a long table for an even number, so it can stand against a wall.
  const width = top.width + (place.shape === "long" && place.seats % 2 === 0 ? 1 : CHAIR * 2);
  const height = top.height + CHAIR * 2;
  if (place.shape === "round") return { width, height };
  const angle = (place.turn * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

const within = (value: number, least: number, most: number) => (least > most ? (least + most) / 2 : Math.min(most, Math.max(least, value)));
const tidy = (value: number) => Math.round(value * 10) / 10;

export function keepInside<Item extends { x: number; y: number }>(item: Item, { width, height }: Size, room: Size): Item {
  return { ...item, x: tidy(within(item.x, width / 2, room.width - width / 2)), y: tidy(within(item.y, height / 2, room.height - height / 2)) };
}

export type Side = "top" | "right" | "bottom" | "left";

/** The outer wall that is closest. */
export function sideOf({ x, y }: { x: number; y: number }, room: Size): Side {
  const far: [Side, number][] = [["top", y], ["bottom", room.height - y], ["left", x], ["right", room.width - x]];
  return far.reduce((best, next) => (next[1] < best[1] ? next : best))[0];
}

/** Nothing sticks out of the room, and doors and windows are in its walls. */
export function settleThing(thing: Thing, room: Size): Thing {
  if (!isInWall(thing.kind)) {
    const size = { width: tidy(within(thing.width, LEAST_THING, room.width)), height: tidy(within(thing.height, LEAST_THING, room.height)) };
    return keepInside({ ...thing, ...size }, size, room);
  }
  const side = sideOf(thing, room);
  const lies = side === "top" || side === "bottom";
  const wall = lies ? room.width : room.height;
  const width = tidy(within(thing.width, 6, wall));
  const along = tidy(within(lies ? thing.x : thing.y, width / 2, wall - width / 2));
  return { ...thing, width, ...(lies ? { x: along, y: side === "top" ? 0 : room.height } : { x: side === "left" ? 0 : room.width, y: along }) };
}

export const settlePlace = (place: Place, room: Size): Place => keepInside(place, spaceOf(place), room);

export function settlePlan({ room, places }: Plan): Plan {
  return {
    room: { ...room, things: room.things.map((thing) => settleThing(thing, room)) },
    places: Object.fromEntries(Object.entries(places).map(([id, place]) => [id, settlePlace(place, room)])),
  };
}

/** A quarter turn clockwise, for a phone that is held upright. */
export function turnPlan({ room, places }: Plan): Plan {
  const { height } = room;
  return {
    room: {
      width: height, height: room.width,
      things: room.things.map((thing) => ({
        ...thing, x: tidy(height - thing.y), y: thing.x, ...(!isInWall(thing.kind) && { width: thing.height, height: thing.width }),
      })),
    },
    places: Object.fromEntries(Object.entries(places).map(([id, place]) => [id, { ...place, x: tidy(height - place.y), y: place.x, turn: (place.turn + 90) % 360 }])),
  };
}

export const turnPlanBack = (plan: Plan): Plan => turnPlan(turnPlan(turnPlan(plan)));

/** Rows of tables between a kitchen and the door: something to start from, until the restaurant has drawn its own room. */
export function starterPlan(tables: { id: string }[]): Plan {
  const columns = Math.min(10, Math.max(3, Math.round(Math.sqrt(tables.length * 1.8))));
  const rows = Math.max(2, Math.ceil(tables.length / columns));
  const [width, height] = [columns * 28 + 14, rows * 22 + 24];
  const styles = [{ shape: "round", seats: 4 }, { shape: "square", seats: 4 }, { shape: "long", seats: 6 }] as const;
  const things: Omit<Thing, "id">[] = [
    { kind: "kitchen", x: 22, y: 7.5, ...USUAL_SIZE.kitchen },
    { kind: "counter", x: width - 23, y: 9, ...USUAL_SIZE.counter },
    { kind: "window", x: 0, y: height * 0.45, ...USUAL_SIZE.window },
    { kind: "window", x: width, y: height * 0.55, ...USUAL_SIZE.window },
    { kind: "window", x: width * 0.22, y: height, ...USUAL_SIZE.window },
    { kind: "window", x: width * 0.78, y: height, ...USUAL_SIZE.window },
    { kind: "door", x: width / 2, y: height, ...USUAL_SIZE.door },
    { kind: "plant", x: 49, y: 5, ...USUAL_SIZE.plant },
    { kind: "plant", x: 4.5, y: height - 4.5, ...USUAL_SIZE.plant },
    { kind: "plant", x: width - 4.5, y: height - 4.5, ...USUAL_SIZE.plant },
  ];
  const places = Object.fromEntries(tables.map(({ id }, index) => {
    const row = Math.floor(index / columns);
    const inRow = Math.min(columns, tables.length - row * columns);
    const place = { ...styles[row % styles.length]!, x: width / 2 + ((index % columns) - (inRow - 1) / 2) * 28, y: 30 + row * 22, turn: 0 };
    return [id, place];
  }));
  return settlePlan({ room: { width, height, things: things.map((thing, index) => ({ id: `s${index + 1}`, ...thing })) }, places });
}

interface Box extends Size {
  x: number;
  y: number;
}
const touches = (one: Box, other: Box) =>
  Math.abs(one.x - other.x) < (one.width + other.width) / 2 && Math.abs(one.y - other.y) < (one.height + other.height) / 2;

/** Gives every table a place. New ones go where there is room, and the room grows when there is none. */
export function completePlan(tables: { id: string }[], room: Room | undefined, saved: Record<string, Place>): Plan {
  if (!room) return starterPlan(tables);
  let { height } = room;
  const places: Record<string, Place> = {};
  for (const { id } of tables) if (saved[id]) places[id] = saved[id];
  const taken: Box[] = [
    ...room.things.filter(({ kind }) => !isFlat(kind)),
    ...Object.values(places).map((place) => ({ x: place.x, y: place.y, ...spaceOf(place) })),
  ];
  for (const { id } of tables) {
    if (places[id]) continue;
    const place: Place = { x: 0, y: 0, shape: "round", seats: 4, turn: 0 };
    const space = spaceOf(place);
    const free = () => {
      for (let y = space.height / 2; y <= height - space.height / 2; y += 2) {
        for (let x = space.width / 2; x <= room.width - space.width / 2; x += 2) {
          const box = { x: tidy(x), y: tidy(y), ...space };
          if (!taken.some((other) => touches(box, other))) return box;
        }
      }
      return undefined;
    };
    let spot = free();
    // What cannot grow any more gets the table in its middle, from where it can be moved.
    if (!spot && height + 20 <= ROOM_LIMITS.most) {
      height += 20;
      spot = free();
    }
    spot ??= { x: room.width / 2, y: height / 2, ...space };
    taken.push(spot);
    places[id] = { ...place, x: spot.x, y: spot.y };
  }
  if (height === room.height) return { room, places };
  // The bottom wall moved, and what is in it goes along.
  const things = room.things.map((thing) => (isInWall(thing.kind) && thing.y === room.height ? { ...thing, y: height } : thing));
  return { room: { ...room, height, things }, places };
}
