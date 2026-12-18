import type { CabinetHardware } from "./hardware-systems";

export type Mount = { cupGap: number; plateHeight: number; overlay: number };
export function mountFor(
  hw: CabinetHardware | undefined,
  overlay: number,
): Mount {
  const gap = hw?.cupGap ?? 5,
    height = hw?.plateHeight ?? 0;
  return {
    cupGap: Number.isFinite(gap) && gap >= 3 && gap <= 7 ? gap : 5,
    plateHeight:
      Number.isFinite(height) && height >= 0 && height <= 6 ? height : 0,
    overlay,
  };
}
export function canSwing(m: Mount) {
  return m.overlay > 0 && m.overlay + m.plateHeight - m.cupGap >= 2.5;
}
// X points into the opening, Z out of the cabinet. Synthetic four-bar
// fitted to the closed/open poses in 67_Intermat_9943_B125_D0.dxf.
// Pivots are engineering estimates, NOT manufacturer pin coordinates.
// For each assumed cup pin, put its fixed pin on the perpendicular
// bisector of the pin's two positions at C5, D0, overlay 17.5.
const ref = Math.atan2(17.9805, -6.1401);
function synthesize(u: number, v: number, b: number) {
  const x = 23.0905 + Math.cos(ref) * u - Math.sin(ref) * v - u;
  const z = 5.4013 + Math.sin(ref) * u + Math.cos(ref) * v - v;
  return { a: u + (x * x + z * z - 2 * z * (b - v)) / (2 * x), b, u, v };
}
// Generic adjustable four-bar for families without a second CAD pose.
// Synthetic pin locations in mm, not drilling dimensions.
const generic = [
  { a: 36, b: -15, u: 7, v: 2.5 },
  { a: 36, b: -2, u: 10, v: 5.5 },
];
const intermat = [synthesize(7, 2.5, -20), synthesize(10, 5.5, -3)];
const nominal = mountFor(undefined, 17.5);
// Lengths derived once per closed installation and invariant with angle.
// This models an adjustable linkage, not compatibility of a particular plate.
export function linkage(angle: number, t: number, m = nominal, sku?: string) {
  const theta = canSwing(m) ? Math.abs(angle) : 0;
  const c = Math.cos(theta),
    s = Math.sin(theta);
  const pivots = sku === "9005604" ? intermat : generic;
  const circles = pivots.map((p) => {
    const a = p.a + m.overlay - 17.5 + m.plateHeight,
      b = p.b,
      u = p.u + m.cupGap - 5,
      v = p.v;
    return {
      a,
      b,
      u,
      v,
      x: a - c * u + s * v,
      z: b - s * u - c * v,
      r2: (a - u) ** 2 + (b - v) ** 2,
    };
  });
  const [p, q] = circles;
  const X = q.x - p.x,
    Z = q.z - p.z,
    d = Math.hypot(X, Z);
  const along = (d * d + p.r2 - q.r2) / (2 * d);
  const side = Math.sign((p.a - p.u) * (q.b - q.v) - (q.a - q.u) * (p.b - p.v));
  const h = side * Math.sqrt(Math.max(0, p.r2 - along * along));
  const x = theta ? p.x + (along * X - h * Z) / d : 0,
    z = theta ? p.z + (along * Z + h * X) / d : 0;
  return {
    x,
    z,
    c,
    s,
    outerX: x - s * t,
    outerZ: z + c * t,
    links: circles.map(({ a, b, u, v }) => ({
      a,
      b,
      endX: x + c * u - s * v,
      endZ: z + s * u + c * v,
    })),
  };
}
export function hingeFrame(
  sku: string | undefined,
  right: boolean,
  a: number,
  t: number,
  x = 0,
  y = 0,
  z = 0,
  m = nominal,
) {
  const pose = linkage(a, t, m, sku);
  const sign = right ? -1 : 1;
  const inverse = right ? a < 0 : a > 0;
  const c = pose.c,
    s = (inverse ? sign : -sign) * pose.s,
    dx = sign * pose.x,
    dz = pose.z;
  return [
    c,
    0,
    s,
    x + (inverse ? -c * dx - s * dz : dx),
    0,
    1,
    0,
    y,
    -s,
    0,
    c,
    z + (inverse ? s * dx - c * dz : dz),
  ];
}
export function hingeBars(
  right: boolean,
  angle: number,
  t: number,
  m = nominal,
  sku?: string,
) {
  const side = right ? -1 : 1;
  const pose = linkage(angle, t, m, sku);
  const bars: {
    name: string;
    x: number;
    z: number;
    dx: number;
    dz: number;
    w: number;
    h: number;
  }[] = [];
  function bar(
    name: string,
    x: number,
    z: number,
    X: number,
    Z: number,
    w: number,
    h: number,
  ) {
    bars.push({
      name,
      x: (side * (x + X)) / 2,
      z: (z + Z) / 2,
      dx: side * (X - x),
      dz: Z - z,
      w,
      h,
    });
  }
  const base = m.overlay + m.plateHeight;
  bar("планка", m.overlay, -37, base + 4, -37, 19, 49);
  const [p, q] = pose.links;
  bar("основание петли", base + 2, -37, p.a, p.b, 6, 14);
  bar("стойка петли", p.a, p.b, q.a, q.b, 5, 13);
  for (const [i, l] of pose.links.entries())
    bar("рычаг петли " + (i + 1), l.a, l.b, l.endX, l.endZ, 3, i ? 8 : 13);
  return bars;
}
