/**
 * The restaurant seen from above. One unit is 10 cm, counted from the top left corner inside the walls.
 * Everything is placed by its middle.
 */
export const TABLE_SHAPES = ["round", "square", "long", "booth", "corner", "bar"] as const;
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
/** A sofa along the edge of a table, with its back. */
export const SOFA = 5.2;
const STOOL = 4.8;
/** A little air on the sides where nobody sits. */
const AIR = 0.5;

const half = (seats: number) => [Math.ceil(seats / 2), Math.floor(seats / 2)] as const;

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
  const [more, fewer] = half(seats);
  if (shape === "booth") return { width: Math.max(8, more * 6), height: 8 };
  if (shape === "corner") {
    const [top, side] = half(seats - 1);
    return { width: Math.max(8, top * 5.6), height: Math.max(8, side * 5.6) };
  }
  if (shape === "bar") return { width: Math.max(8, seats * 5.6), height: 5.6 };
  return { width: Math.max(14, fewer * 6.2 + 1.5), height: 9 };
}

export interface Seat {
  kind: "chair" | "sofa" | "sofaCorner" | "stool";
  /** From the middle of the table top. */
  x: number;
  y: number;
  /** Where its back points, as a step of one unit away from the table. */
  away: { x: number; y: number };
}

const SIDES = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];

/** Where people sit, before the table is turned. */
export function seatsOf(place: Pick<Place, "shape" | "seats">): Seat[] {
  const { shape, seats } = place;
  const { width, height } = topOf(place);
  if (shape === "round") {
    return Array.from({ length: seats }, (_, index) => {
      const angle = (index / seats) * 2 * Math.PI - Math.PI / 2;
      const away = { x: Math.cos(angle), y: Math.sin(angle) };
      return { kind: "chair", x: away.x * (width / 2 + 1.7), y: away.y * (width / 2 + 1.7), away };
    });
  }
  // One of those on a corner sofa sits right in the corner.
  const [more, fewer] = half(shape === "corner" ? seats - 1 : seats);
  const [kind, out, at] = ({
    square: ["chair", 1.7, SIDES.map((_, side) => Math.floor(seats / 4) + (side < seats % 4 ? 1 : 0))],
    // At a long table people face each other. Only someone left over sits at its end.
    long: ["chair", 1.7, [fewer, fewer, seats % 2, 0]],
    booth: ["sofa", 2.2, [more, fewer, 0, 0]],
    corner: ["sofa", 2.2, [more, 0, fewer, 0]],
    bar: ["stool", 2.6, [0, seats, 0, 0]],
  } as const)[shape];
  const inCorner: Seat[] = shape === "corner" ? [{ kind: "sofaCorner", x: -width / 2 - out, y: -height / 2 - out, away: SIDES[0]! }] : [];
  return inCorner.concat(SIDES.flatMap((away, side) => Array.from({ length: at[side]! }, (_, index) => {
    const along = ((index + 0.5) / at[side]! - 0.5) * (away.x ? height : width);
    return { kind, x: away.x ? away.x * (width / 2 + out) : along, y: away.y ? away.y * (height / 2 + out) : along, away };
  })));
}

/** How far the table and its seats reach from the middle of the table top, before it is turned. */
function reachOf(place: Pick<Place, "shape" | "seats">): Record<Side, number> {
  const { width, height } = topOf(place);
  const [across, down] = [width / 2, height / 2];
  if (place.shape === "booth") return { left: across + AIR, right: across + AIR, top: down + SOFA, bottom: down + SOFA };
  if (place.shape === "corner") return { left: across + SOFA, right: across + AIR, top: down + SOFA, bottom: down + AIR };
  if (place.shape === "bar") return { left: across + AIR, right: across + AIR, top: down + AIR, bottom: down + STOOL };
  // Nobody sits at the ends of a long table for an even number, so it can stand against a wall.
  const ends = place.shape === "long" && place.seats % 2 === 0 ? AIR : CHAIR;
  return { left: across + ends, right: across + ends, top: down + CHAIR, bottom: down + CHAIR };
}

/** What the table and its seats take up in the room. */
export function spaceOf(place: Pick<Place, "shape" | "seats" | "turn">): Size {
  const reach = reachOf(place);
  const [width, height] = [reach.left + reach.right, reach.top + reach.bottom];
  if (place.shape === "round") return { width, height };
  const angle = (place.turn * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

/** Where the middle of the table top is, seen from the middle of all it takes up. With seats on one side only, that is not the same. */
export function topFromMiddle(place: Pick<Place, "shape" | "seats" | "turn">): { x: number; y: number } {
  const reach = reachOf(place);
  const [x, y] = [(reach.left - reach.right) / 2, (reach.top - reach.bottom) / 2];
  const angle = (place.turn * Math.PI) / 180;
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
}

const within = (value: number, least: number, most: number) => (least > most ? (least + most) / 2 : Math.min(most, Math.max(least, value)));
const tidy = (value: number) => Math.round(value * 10) / 10;

/** Rounds towards the middle of the room, so that nothing touches a wall, whichever way the room is turned. */
export function keepInside<Item extends { x: number; y: number }>(item: Item, { width, height }: Size, room: Size): Item {
  const fit = (value: number, size: number, most: number) => {
    const least = Math.ceil(size * 5 - 1e-6) / 10;
    return tidy(within(value, least, most - least));
  };
  return { ...item, x: fit(item.x, width, room.width), y: fit(item.y, height, room.height) };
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

interface Box extends Size {
  x: number;
  y: number;
}
const touches = (one: Box, other: Box) =>
  Math.abs(one.x - other.x) < (one.width + other.width) / 2 && Math.abs(one.y - other.y) < (one.height + other.height) / 2;

type Seating = Omit<Place, "x" | "y">;
const seating = (shape: TableShape, seats: number, turn = 0): Seating => ({ shape, seats, turn });

/** In a real restaurant hardly two tables next to each other are the same. */
const STYLES = {
  leftWall: [seating("booth", 4), seating("booth", 6)],
  rightWall: [seating("square", 2), seating("booth", 4), seating("long", 4, 90)],
  middle: [
    seating("round", 2), seating("round", 8), seating("square", 4),
    seating("square", 4, 45), seating("long", 8), seating("round", 5),
    seating("square", 2), seating("long", 6), seating("round", 3), seating("round", 6), seating("square", 2, 45), seating("long", 10), seating("square", 8),
  ],
  added: [seating("round", 4), seating("square", 2), seating("long", 6), seating("round", 6), seating("square", 4)],
};
const AISLE = 8;
const [BEFORE_ROWS, BETWEEN_ROWS, AFTER_ROWS] = [21, 6, 9];
const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

interface Row {
  ids: string[];
  all: Seating[];
  height: number;
}

/** The tables in this many rows, and how big a room they need. */
function inRows(tables: { id: string }[], count: number): Size & { rows: Row[] } {
  let [next, from] = [0, 0];
  const rows = Array.from({ length: count }, (_, row) => {
    const ids = tables.slice(from, (from += Math.ceil((tables.length - from) / (count - row)))).map(({ id }) => id);
    const last = row === count - 1 && row > 0;
    const left = last ? seating("corner", 5, 270) : STYLES.leftWall[row % STYLES.leftWall.length]!;
    const right = ids.length < 2 ? [] : [row === 0 ? seating("corner", 6, 90) : last ? seating("bar", 4, 90) : STYLES.rightWall[row % STYLES.rightWall.length]!];
    const middle = Array.from({ length: Math.max(0, ids.length - 2) }, () => STYLES.middle[next++ % STYLES.middle.length]!);
    const all = [left, ...middle, ...right];
    // The sofa in the corner at the top stands next to the kitchen, not in the row.
    const height = Math.max(...(row === 0 && right.length ? all.slice(0, -1) : all).map((one) => spaceOf(one).height));
    return { ids, all, height };
  });
  const height = Math.round(BEFORE_ROWS + sum(rows.map((row) => row.height)) + (count - 1) * BETWEEN_ROWS + AFTER_ROWS);
  const width = Math.max(100, height * 1.3, ...rows.map(({ all }) => sum(all.map((one) => spaceOf(one).width)) + AISLE * (all.length - 1)));
  return { rows, height, width: Math.round(width) };
}

/**
 * Something to start from, until the restaurant has drawn its own room: sofas in the corners, booths along the walls,
 * seats at the window, and tables of all sizes in between.
 */
export function starterPlan(tables: { id: string }[]): Plan {
  // As many rows as show everything the biggest on a wide screen.
  const scale = ({ width, height }: Size) => Math.min(1.8 / width, 1 / height) / (Math.max(width, height) > ROOM_LIMITS.most ? 100 : 1);
  const { rows, width, height } = Array.from({ length: Math.max(1, Math.ceil(tables.length / 3)) }, (_, index) => inRows(tables, index + 1))
    .reduce((best, other) => (scale(other) > scale(best) ? other : best));

  const places: Record<string, Place> = {};
  let above = BEFORE_ROWS;
  for (const [row, { ids, all, height: tall }] of rows.entries()) {
    const gap = (width - sum(all.map((one) => spaceOf(one).width))) / Math.max(1, all.length - 1);
    let x = 0;
    for (const [index, one] of all.entries()) {
      const space = spaceOf(one);
      const inCorner = one.shape === "corner" ? (row === 0 ? space.height / 2 : height - space.height / 2) : undefined;
      // Not all in one line, which no restaurant is.
      const aside = ((tall - space.height) / 2) * [0, -0.7, 0, 0.7][index % 4]!;
      if (ids[index]) places[ids[index]] = { ...one, x: x + space.width / 2, y: inCorner ?? above + tall / 2 + aside };
      x += space.width + gap;
    }
    above += tall + BETWEEN_ROWS;
  }

  const boxes: Box[] = Object.values(places).map((place) => ({ x: place.x, y: place.y, ...spaceOf(place) }));
  const bar = Object.values(places).find(({ shape }) => shape === "bar");
  const corner = Object.values(places).find(({ shape, turn }) => shape === "corner" && turn === 90);
  const free = [55, width - (corner ? spaceOf(corner).width : 0) - 7] as const;
  const counter = Math.min(USUAL_SIZE.counter.width, free[1] - free[0]);
  const { plant, window } = USUAL_SIZE;
  const things: Omit<Thing, "id">[] = [
    { kind: "kitchen", x: 22, y: 7.5, ...USUAL_SIZE.kitchen },
    { kind: "counter", x: (free[0] + free[1]) / 2, y: 7, width: counter, height: USUAL_SIZE.counter.height },
    { kind: "window", x: 0, y: height * 0.45, ...window },
    { kind: "window", x: width, y: bar?.y ?? height * 0.6, ...window },
    { kind: "window", x: width * 0.24, y: height, ...window },
    { kind: "window", x: width * 0.76, y: height, ...window },
    { kind: "door", x: width / 2, y: height, ...USUAL_SIZE.door },
    ...[{ x: 49, y: 5 }, { x: width / 2 - 13, y: height - 4.5 }, { x: width / 2 + 13, y: height - 4.5 }, { x: width - 4.5, y: height - 4.5 }]
      .filter((spot) => !boxes.some((box) => touches(box, { ...spot, ...plant }))).slice(0, 3).map((spot) => ({ kind: "plant" as const, ...spot, ...plant })),
  ];
  return settlePlan({ room: { width, height, things: things.map((thing, index) => ({ id: `s${index + 1}`, ...thing })) }, places });
}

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
    const place = STYLES.added[Object.keys(places).length % STYLES.added.length]!;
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
