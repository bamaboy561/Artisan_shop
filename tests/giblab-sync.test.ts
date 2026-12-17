import assert from "node:assert/strict";
import test from "node:test";
import {
  readWorkshopPreview,
  canPreviewProject,
} from "../features/production/giblab-preview";
import { previewGibLabMaterials } from "../features/production/giblab-match";
import { customerReport } from "../features/cutting/customer-report";
import type { MaterialLine } from "../features/cutting/material-lines";
import { normalizeGibLabOrderSettings } from "../features/production/giblab-orders";
const file = Buffer.from(
  '<project name="R-1701"><good typeId="sheet" code="001" id="6" l="2800" name="Новый дуб" t="16" w="2070"/><operation cMaterialCount="2" typeId="CS"><material id="6" count="2"/></operation></project>',
);
const summary = readWorkshopPreview(file, "R-1701")!;
const oak: MaterialLine = {
  kind: "SHEET",
  name: "Дуб",
  sku: "001",
  thicknessMm: 16,
  widthMm: null,
  format: "2070×2800",
  quantity: null,
  source: "STOCK",
  productId: "oak",
  note: null,
};
const edge: MaterialLine = {
  ...oak,
  kind: "EDGE",
  productId: "edge",
  name: "ПВХ",
  sku: "002",
  thicknessMm: 1,
  widthMm: 22,
  format: null,
};
test("UNC and current delivery required, opt-in only", () => {
  const date = new Date();
  const accept = (
    root: string,
    revision = date.toISOString(),
    status = "written",
  ) => canPreviewProject(root, revision, date, status);
  const unc = String.raw`\\shop\projects`;
  assert.equal(normalizeGibLabOrderSettings({}).preview, false);
  assert.ok(accept(unc));
  assert.ok(!accept("D:/projects"));
  assert.ok(!accept(unc, "old"));
  assert.ok(!accept(unc, date.toISOString(), "stale"));
});
test("partial and foreign projects cannot be used", () => {
  assert.ok(summary);
  assert.equal(readWorkshopPreview(file, "R-1702"), null);
  assert.equal(readWorkshopPreview(file.subarray(0, -10), "R-1701"), null);
});
test("linked by SKU even after rename and reversed size", () => {
  const item = previewGibLabMaterials(summary, [], [oak])[0];
  assert.equal(item.line.productId, "oak");
  assert.equal(item.line.name, "Новый дуб");
  assert.equal(item.line.quantity, 2);
});
test("unknown sheets are supplied by customer, wrong thickness requires review", () => {
  assert.equal(
    previewGibLabMaterials(summary, [], [edge])[0].line.source,
    "CLIENT",
  );
  assert.ok(
    previewGibLabMaterials(summary, [], [{ ...oak, thicknessMm: 18 }])[0]
      .conflict,
  );
});
test("edge by name with matching dimensions, ambiguous or wrong width blocked", () => {
  const s = {
    ...summary,
    sheets: [],
    bands: [
      {
        name: "ПВХ",
        code: null,
        widthMm: 22,
        thicknessMm: 1,
        meters: 5.7,
        metersWithWaste: null,
      },
    ],
  };
  assert.equal(previewGibLabMaterials(s, [], [edge])[0].line.productId, "edge");
  assert.ok(
    previewGibLabMaterials(s, [], [edge, { ...edge, productId: "other" }])[0]
      .conflict,
  );
  assert.ok(
    previewGibLabMaterials(s, [], [{ ...edge, widthMm: 19 }])[0].conflict,
  );
  assert.equal(
    previewGibLabMaterials(
      s,
      [{ ...edge, source: "CLIENT", productId: null, sku: null }],
      [edge],
    )[0].line.source,
    "CLIENT",
  );
});
test("customer preview hides staff notes and conflicting amounts", () => {
  const data = {
    materials: [{ ...oak, quantity: 2, note: "секрет" }],
    number: "R-1701",
    quote: {
      total: 600,
      unpricedHoles: 0,
      lines: [{ key: "s", label: "Распил", detail: "2 листа", amount: 600 }],
    },
    agreed: 600,
    dueDate: "2026-12-19",
  };
  const report = customerReport(data);
  assert.equal(report.warnings.length, 0);
  assert.match(report.text, /19.12.2026/);
  assert.match(report.text, /Стоимость работ — 600/);
  assert.doesNotMatch(report.text, /секрет/);
  assert.match(
    customerReport({ ...data, agreed: 500 }).text,
    /Стоимость работ — уточняется/,
  );
});

import { manualGibLabProject } from "../features/production/giblab-manual";
test("manual orders preserve stock and edge quantities without inventing a cut map", () => {
  const base = {
    note: null,
    sku: "A1",
    source: "STOCK",
    name: 'Дуб & "ясень"',
    widthMm: null,
    format: "2800×2070",
    thicknessMm: 16,
  };
  const xml = manualGibLabProject("R-1701", "", [
    { ...base, kind: "SHEET", quantity: 3 },
    {
      ...base,
      source: "CLIENT",
      kind: "EDGE",
      format: null,
      quantity: 12.5,
      widthMm: 22,
      thicknessMm: 0.8,
    },
  ]);
  assert.match(xml, /typeId="sheet"[^>]*l="2800" w="2070" count="3"/);
  assert.match(
    xml,
    /typeId="band"[^>]*t="0.8" w="22" count="12.5" comment="Привозной"/,
  );
  assert.ok(xml.includes("Дуб &amp; &quot;ясень&quot;"));
  assert.equal(readWorkshopPreview(Buffer.from(xml), "R-1701"), null);
  assert.equal(
    readWorkshopPreview(
      Buffer.from(xml.replace('typeId="CS"', 'typeId="CS" cMaterialCount="2"')),
      "R-1701",
    )?.sheets[0].sheets,
    2,
  );
});
