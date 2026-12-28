import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode, Ref } from "react";
import { isInWall, type Place, type Room, type Seat, seatsOf, sideOf, SOFA, spaceOf, type TableShape, type Thing, type ThingKind, topFromMiddle, topOf } from "../../../shared/floor.ts";
import type { Translate } from "../text.ts";
import styles from "./room.module.css";

/** How far the walls reach around the room. */
export const EDGE = 2.2;
const WALL = 1.3;

export const thingNames = (t: Translate): Record<ThingKind, string> => ({
  kitchen: t("Kitchen"), counter: t("Counter"), toilets: t("Toilets"), stairs: t("Stairs"), area: t("Area"), wall: t("Wall"), door: t("Door"), window: t("Window"), plant: t("Plant"),
});
/** The others are known by how they look. */
export const hasName = (kind: ThingKind) => ["kitchen", "counter", "toilets", "area"].includes(kind);

const at = (x: number, y: number, width: number, height: number) => ({ "--x": x + EDGE, "--y": y + EDGE, "--wide": width, "--high": height }) as CSSProperties;

/** The walls and the floor. What is in the room goes on top, each at its own spot. */
export function Walls({ room, drawn, grid, children, ...rest }: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement>; room: Room; /** Draws itself, once. */ drawn?: boolean; grid?: boolean; children: ReactNode }) {
  const [width, height] = [room.width + EDGE * 2, room.height + EDGE * 2];
  return (
    <div className={styles.scroll}>
      <div {...rest} className={styles.room} data-drawn={drawn || undefined} style={{ "--w": width, "--h": height } as CSSProperties}>
        <svg className={styles.walls} viewBox={`${-EDGE} ${-EDGE} ${width} ${height}`} aria-hidden="true">
          {grid && (
            <>
              <defs><pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" className={styles.gridLine} /></pattern></defs>
              <rect width={room.width} height={room.height} fill="url(#grid)" />
            </>
          )}
          <rect x={-WALL / 2} y={-WALL / 2} width={room.width + WALL} height={room.height + WALL} pathLength={1} className={styles.wall} strokeWidth={WALL} />
        </svg>
        {children}
      </div>
    </div>
  );
}

export const shapeNames = (t: Translate): Record<TableShape, string> => ({
  round: t("Round"), square: t("Square"), long: t("Long"), booth: t("Booth"), corner: t("Corner sofa"), bar: t("Bar"),
});

/** The table top and everything around it. */
export function TableDrawing({ place, taken = 0 }: { place: Pick<Place, "shape" | "seats" | "turn">; /** How many seats have someone on them. */ taken?: number }) {
  const space = spaceOf(place);
  const middle = topFromMiddle(place);
  const { width, height } = topOf(place);
  const shape = place.shape === "round" ? { cx: 0, cy: 0, r: width / 2 } : { x: -width / 2, y: -height / 2, width, height };
  const Top = place.shape === "round" ? "circle" : "rect";
  return (
    <svg viewBox={`${-space.width / 2} ${-space.height / 2} ${space.width} ${space.height}`} aria-hidden="true">
      <g transform={`translate(${middle.x} ${middle.y}) rotate(${place.turn})`}>
        <Sofa shape={place.shape} width={width} height={height} />
        {seatsOf(place).map(({ x, y, away, kind }, index) => (
          <g key={index} transform={`translate(${x} ${y})`}>
            <g className={styles.chair} data-kind={kind} data-taken={index < taken || undefined} style={{ "--dx": away.x, "--dy": away.y } as CSSProperties}>
              <g transform={`rotate(${(Math.atan2(away.y, away.x) * 180) / Math.PI + 90})`}><SeatDrawing kind={kind} /></g>
            </g>
          </g>
        ))}
        <Top {...shape} className={styles.ring} />
        <Top {...shape} className={styles.top} />
      </g>
    </svg>
  );
}

function SeatDrawing({ kind }: { kind: Seat["kind"] }) {
  if (kind === "stool") return <circle r={1.9} />;
  if (kind === "sofaCorner") return <rect x={-1.45} y={-1.45} width={3.1} height={3.1} />;
  if (kind === "sofa") return <rect x={-2.65} y={-1.45} width={5.3} height={3.1} />;
  return <><rect x={-1.9} y={-1.7} width={3.8} height={3.6} /><path d="M-2.1 -1.9H2.1" /></>;
}

/** The frame and the back of a sofa, in one piece. Its cushions are the seats. */
function Sofa({ shape, width, height }: { shape: TableShape; width: number; height: number }) {
  const [right, bottom] = [width / 2, height / 2];
  const back = SOFA - 0.7;
  if (shape === "booth") {
    return [-1, 1].map((side) => <path key={side} className={styles.sofa} d={`M${-right} ${side * bottom}V${side * (bottom + back)}H${right}V${side * bottom}`} />);
  }
  if (shape === "corner") return <path className={styles.sofa} d={`M${right} ${-bottom}V${-bottom - back}H${-right - back}V${bottom}H${-right}`} />;
  return null;
}

/** A table with its seats and its number. The number stays upright, however the table is turned. */
export function TableSpot({ place, label, taken, tip, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  place: Place; label: string; taken: number; tip?: ReactNode; children?: ReactNode;
}) {
  const space = spaceOf(place);
  const middle = topFromMiddle(place);
  return (
    <button
      type="button" {...rest} className={styles.table} data-taken={taken > 0 || undefined}
      style={{ ...at(place.x, place.y, space.width, space.height), "--mx": middle.x, "--my": middle.y, ...rest.style } as CSSProperties}
    >
      <span className={styles.body}>
        <TableDrawing place={place} taken={taken} />
        <span className={styles.number} data-length={label.length > 4 ? "long" : label.length > 2 ? "middle" : undefined}>{label}</span>
        {children}
      </span>
      {tip && <span className={styles.tip} aria-hidden="true">{tip}</span>}
    </button>
  );
}

/** Only there to be recognised, until the room is being arranged. Then it can be picked up. */
export function ThingSpot({ thing, room, name, children, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "name"> & { thing: Thing; room: Room; name: string; children?: ReactNode }) {
  const { kind, x, y } = thing;
  const side = isInWall(kind) ? sideOf(thing, room) : undefined;
  const upright = side === "left" || side === "right";
  const [width, height] = !side ? [thing.width, thing.height] : upright ? [EDGE * 2, thing.width] : [thing.width, EDGE * 2];
  const inside = (
    <>
      <svg viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`} aria-hidden="true">
        <g transform={side ? `rotate(${{ top: 0, right: 90, bottom: 180, left: 270 }[side]})` : undefined}><ThingDrawing thing={thing} /></g>
      </svg>
      {hasName(kind) && <span className={styles.name}>{thing.name || name}</span>}
      {children}
    </>
  );
  const common = { className: styles.thing, "data-kind": kind, "data-upright": (hasName(kind) && height > width * 1.5) || undefined, style: at(x, y, width, height) };
  return rest.onPointerDown ? <button type="button" {...rest} {...common}>{inside}</button> : <div {...common}>{inside}</div>;
}

function ThingDrawing({ thing: { kind, width, height } }: { thing: Thing }) {
  if (kind === "door") {
    // Two leaves that open into the room.
    const leaf = width / 2;
    return (
      <>
        <rect x={-leaf} y={-WALL - 0.3} width={width} height={WALL + 0.4} className={styles.gap} />
        <path d={`M${-leaf} 0V${leaf}A${leaf} ${leaf} 0 0 0 0 0A${leaf} ${leaf} 0 0 0 ${leaf} ${leaf}V0`} className={styles.swing} />
        <path d={`M${-leaf} 0V${leaf}M${leaf} 0V${leaf}`} className={styles.line} />
      </>
    );
  }
  if (kind === "window") {
    return (
      <>
        <rect x={-width / 2} y={-WALL} width={width} height={WALL} className={styles.gap} />
        <path d={`M${-width / 2} ${-WALL}h${width}v${WALL}h${-width}zM${-width / 2} ${-WALL / 2}h${width}`} className={styles.line} />
      </>
    );
  }
  if (kind === "plant") {
    const reach = Math.min(width, height) / 2;
    return (
      <>
        {Array.from({ length: 8 }, (_, leaf) => (
          <path key={leaf} transform={`rotate(${leaf * 45})`} d={`M0 0C${reach * 0.5} ${-reach * 0.35} ${reach * 0.35} ${-reach * 0.85} 0 ${-reach}C${-reach * 0.35} ${-reach * 0.85} ${-reach * 0.5} ${-reach * 0.35} 0 0Z`} className={styles.leaf} />
        ))}
        <circle r={reach * 0.16} className={styles.solid} />
      </>
    );
  }
  const outline = <rect x={-width / 2 + 0.2} y={-height / 2 + 0.2} width={Math.max(0.1, width - 0.4)} height={Math.max(0.1, height - 0.4)} className={styles.box} />;
  if (kind === "wall") return <rect x={-width / 2} y={-height / 2} width={width} height={height} className={styles.solid} />;
  if (kind === "area" || kind === "toilets") return outline;
  // The rest is drawn lying down and turned when it stands.
  const [long, short] = width >= height ? [width, height] : [height, width];
  const left = -long / 2;
  const back = -short / 2;
  return (
    <>
      {outline}
      <g transform={width >= height ? undefined : "rotate(90)"} className={styles.line}>
        {kind === "stairs" && Array.from({ length: Math.max(1, Math.floor(long / 2.6) - 1) }, (_, step) => <path key={step} d={`M${left + (step + 1) * 2.6} ${back}V${-back}`} />)}
        {kind === "counter" && short >= 4 && <path d={`M${left + 1.2} ${back + 1.2}H${-left - 1.2}V${-back - 1.2}H${left + 1.2}Z`} />}
        {kind === "kitchen" && short >= 11 && long >= 26 && (
          <>
            <path d={`M${left + 0.4} ${back + 5}H${-left - 0.4}`} />
            {[0, 1, 2, 3].map((ring) => <circle key={ring} cx={left + 4 + ring * 3} cy={back + 2.5} r={1.1} />)}
            <path d={`M${-left - 10} ${back + 1.2}h7v2.6h-7zM${-left - 6.5} ${back + 1.2}v2.6`} />
          </>
        )}
      </g>
    </>
  );
}
