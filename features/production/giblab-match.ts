import type { MaterialLine } from "../cutting/material-lines";
import type { GibLabProjectSummary } from "./giblab-project-read";
import { parseSheetSizeMm } from "./giblab-catalog";

const norm = (s?: string | null) =>
  s?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
function compatible(a: MaterialLine, b: MaterialLine) {
  if (a.kind !== b.kind) return false;
  if (
    a.thicknessMm != null &&
    b.thicknessMm != null &&
    a.thicknessMm !== b.thicknessMm
  )
    return false;
  if (a.kind === "EDGE")
    return a.widthMm == null || b.widthMm == null || a.widthMm === b.widthMm;
  const x = parseSheetSizeMm(a.format),
    y = parseSheetSizeMm(b.format);
  return !x || !y || (x.width === y.width && x.length === y.length);
}
export function previewGibLabMaterials(
  summary: GibLabProjectSummary,
  existing: MaterialLine[],
  catalog: MaterialLine[],
) {
  const raw: MaterialLine[] = [
    ...summary.sheets.map((s) => ({
      kind: "SHEET" as const,
      source: "CLIENT" as const,
      productId: null,
      name: s.name,
      sku: s.code,
      thicknessMm: s.thicknessMm,
      widthMm: null,
      format: s.lengthMm && s.widthMm ? s.lengthMm + "×" + s.widthMm : null,
      quantity: s.sheets,
      note: "Из GibLab",
    })),
    ...summary.bands.map((b) => ({
      kind: "EDGE" as const,
      source: "CLIENT" as const,
      productId: null,
      name: b.name,
      sku: b.code,
      thicknessMm: b.thicknessMm,
      widthMm: b.widthMm,
      format: null,
      quantity: b.meters,
      note: "Из GibLab",
    })),
  ];
  return raw.map((line: MaterialLine) => {
    const code = norm(line.sku);
    const sameName = (p: MaterialLine) =>
      p.kind === line.kind && norm(p.name) === norm(line.name);
    const sameCode = (p: MaterialLine) => !!code && norm(p.sku) === code;
    const prior = existing.filter(
      (p) =>
        sameName(p) && compatible(line, p) && (!code || !p.sku || sameCode(p)),
    );
    const manual = prior.filter(
      (p) => p.source === "CLIENT" && p.note !== "Из GibLab",
    );
    if (
      manual.length === 1 &&
      prior.length === 1 &&
      line.quantity &&
      line.quantity > 0 &&
      norm(line.name)
    )
      return {
        line: { ...line, note: manual[0].note },
        reason: "Привозной по заявке",
        conflict: false,
      };
    const byCode = catalog.filter(sameCode);
    const names = catalog.filter(sameName);
    const candidates = code ? byCode : names;
    const matches = candidates.filter((p) => compatible(line, p));
    const conflict = () => ({
      line,
      reason: "Проверить артикул, название и размеры",
      conflict: true,
    });
    if (
      manual.length ||
      matches.length > 1 ||
      !norm(line.name) ||
      !line.quantity ||
      line.quantity < 0
    )
      return conflict();
    const product = matches[0];
    if (!product) {
      if (
        candidates.length ||
        names.length ||
        prior.some((p) => p.source === "STOCK")
      )
        return conflict();
      return { line, reason: "Привозной · нет в каталоге", conflict: false };
    }
    if (
      code &&
      names.length &&
      !names.some((n) => n.productId === product.productId)
    )
      return conflict();
    const saved = prior.find((p) => p.productId === product.productId);
    return {
      line: {
        ...line,
        source: "STOCK" as const,
        productId: product.productId,
        sku: product.sku,
        thicknessMm: line.thicknessMm ?? product.thicknessMm,
        widthMm: line.widthMm ?? product.widthMm,
        format: line.format ?? product.format,
        note: saved?.note ?? line.note,
      },
      reason:
        "Магазин · " +
        product.sku +
        (norm(product.name) !== norm(line.name) ? " · " + product.name : ""),
      conflict: false,
    };
  });
}
