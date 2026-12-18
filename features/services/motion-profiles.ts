import type { HingeSystemId, DrawerSystemId } from "./hardware-systems";
import { runnerPlan } from "./runner-drilling";
const cad =
  "https://ihnlver43yzmlyywutd270y.blob.core.windows.net/medias/addon/cad/";
export const hingeArticles: Record<HingeSystemId, string[]> = {
  standard: [],
  "hettich-intermat": ["9005604"],
  "hettich-sensys": ["9071205", "9117734"],
  "samet-master": ["10100412Y", "10102412Y"],
  "samet-star": ["101731Y"],
  nuomi: ["8022061", "8022161"],
};
export const hingeDocs: Record<string, string> = {
  9005604: cad + "Intermat_9943_B125_KB_2d.zip",
  9071205: cad + "9071205_3d.zip",
  9117734: "https://shop.hettich.com/gb_EN/p/9117734",
  "10100412Y":
    "https://sma.samet.com.tr/storage/uploads/product-files/brochure-en-14.pdf#page=8",
  "10102412Y":
    "https://sma.samet.com.tr/storage/uploads/product-files/brochure-en-14.pdf",
  "101731Y": "https://www.samet.com.tr/us-EN/services/support",
  8022061:
    "https://nuomihome.com/product/3d-adjustment-quick-mounted-three-section-force-damping-hinge/",
  8022161:
    "https://nuomihome.com/product/luxuriance-series-three-section-force-damping-hinge/",
};
// Hettich 67_Intermat_9943_B125_D0.dxf linked from 9005604.
// Door 19, C5, D0. Inner edge (317.6884,137.4842) -> (312.2871,114.3937).
// Interpolate the inner corner. A fixed axis through these poses would
// drive the corner into the carcass mid-swing. Inverse undoes the same pose.
const theta = Math.atan2(6.1401, -17.9805);
export function hingeFrame(
  sku: string | undefined,
  right: boolean,
  a: number,
  t: number,
  x = 0,
  y = 0,
  z = 0,
) {
  const c = Math.cos(a),
    s = Math.sin(a);
  const cad = sku === "9005604";
  const angle = Math.abs(a);
  const dx = cad ? ((right ? -1 : 1) * 23.0905 * angle) / theta : -s * t;
  const dz = cad ? (5.4013 * (1 - c)) / (1 - Math.cos(theta)) : (1 - c) * t;
  const inverse = cad && (right ? a < 0 : a > 0);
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
// CAD top/side views. Longitudinal coordinate zero = first fixing at 37 mm.
// Only the continuous straight sections are measured. Clamps and intermediate
// stage position remain approximate. The opposite hand mirrors the left.
const rails: Record<string, [string, number, number, number?]> = {
  "9256852": ["9256852", 250, 176.5],
  "9256856": ["9256856", 300, 176.5],
  "9256860": ["9256860", 350, 238],
  "9256864": ["9256864", 400, 258.5],
  "9256868": ["9256868", 450, 288],
  "9256872": ["9256872", 500, 312.5],
  "9318634": ["9318634", 400, 235],
  "9318638": ["9318638", 450, 267],
  "9318642": ["9318642", 500, 267],
  "9318175": ["9256984", 400, 239, 293.15],
  "9318177": ["9256988", 450, 271, 328.15],
  "9318179": ["9256992", 500, 271, 368.15],
};
const travel: Record<string, number> = {
  9318634: 326,
  9318638: 355,
  9318642: 395,
  11662153000: 335,
  11662154000: 385,
  11662155000: 450,
  11662156000: 500,
};
export function runnerMotion(id: DrawerSystemId | undefined, nl: number) {
  const plan = runnerPlan(id ?? "ball", nl);
  const sku = plan.skus[0];
  const data = rails[sku];
  const stroke = travel[sku];
  const source =
    id === "hettich-quadro-25-you"
      ? "https://www.hettich.com/fileadmin/Media_Center/Catalogue/CVD_Runners_Cat_Master_Complete_LR.pdf#page=35"
      : id === "samet-so-class"
        ? "https://www.samet.com.tr/uploads/katalog/files/1599208994418c.pdf#page=97"
        : plan.source;
  return {
    skus: plan.skus,
    source,
    stroke: stroke ?? nl,
    measured: stroke !== undefined,
    profile:
      data && data[1] === nl
        ? { url: cad + data[0] + "_3d.zip", end: data[2], middle: data[3] }
        : undefined,
  };
}
