import { parseSheetSizeMm } from "./giblab-catalog";
import { emptyGibLabProject } from "./giblab-orders";
import type { MaterialLine } from "../cutting/material-lines";

type Line = Pick<
  MaterialLine,
  "name" | "sku" | "format" | "widthMm" | "thicknessMm" | "quantity" | "note"
> & { kind: string; source: string };
function attribute(key: string, value: string | number | null | undefined) {
  if (value == null || value === "") return "";
  const text = String(value)
    .replace(/[\u0000-\u001f]/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
  return " " + key + '="' + text + '"';
}

// Заказанное количество и доступный формат — не результат оптимизации.
// Не создаём фиктивные детали и не подставляем cMaterialCount / elLength.
export function manualGibLabProject(
  name: string,
  comment: string,
  lines: Line[],
) {
  const out = emptyGibLabProject(name, comment)
    .replace(
      "<project ",
      () => '<project artisanDraft="1"' + attribute("name", name) + " ",
    )
    .replace("</project>\n", "");
  const body = lines.map((line, index) => {
    const sheet = line.kind === "SHEET";
    const tool = 2 + index * 2,
      good = tool + 1;
    const size = sheet ? parseSheetSizeMm(line.format, line.name) : null;
    const qty =
      line.quantity != null && line.quantity > 0 ? line.quantity : null;
    const format =
      attribute("l", size?.length) +
      attribute("w", sheet ? size?.width : line.widthMm);
    const attrs =
      attribute("name", line.name) +
      attribute("code", line.sku) +
      attribute("t", line.thicknessMm) +
      format +
      attribute("count", qty) +
      attribute("comment", line.source === "CLIENT" ? "Привозной" : null);
    const stock = size
      ? '<part id="' +
        (index + 1) +
        '"' +
        format +
        attribute("count", qty ?? 10000) +
        "/>"
      : "";
    return (
      '<good id="' +
      tool +
      '" typeId="' +
      (sheet ? "tool.cutting" : "tool.edgeline") +
      '"/>\n' +
      '<good id="' +
      good +
      '" typeId="' +
      (sheet ? "sheet" : "band") +
      '"' +
      attrs +
      ">" +
      stock +
      "</good>\n" +
      '<operation typeId="' +
      (sheet ? "CS" : "EL") +
      '" id="' +
      (index + 1) +
      '" tool1="' +
      tool +
      '"' +
      (sheet ? ' cSizeMode="1"' : "") +
      '><material id="' +
      good +
      '"' +
      attribute("count", qty) +
      "/></operation>"
    );
  });
  return out + body.join("\n") + "\n</project>\n";
}
