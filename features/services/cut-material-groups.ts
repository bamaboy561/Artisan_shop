// Одна заявка на распил из нескольких материалов: корпус из ЛДСП, фасады
// из МДФ, задние стенки и днища ящиков из ХДФ. Детали делятся на группы
// по артикулу, толщине и формату листа: у каждой группы своя карта
// раскроя, листы и стоимость, а клиент видит одну сумму и одну заявку.

// Основной материал калькулятора (выбор на шаге «Материал»): детали без
// своего материала относятся к нему.
export const MAIN_MATERIAL_GROUP = "main";

// ХДФ 3 мм 2800 × 2070 из ручных материалов калькулятора: на него
// конструктор отправляет задние стенки и днища ящиков.
export const HDF_PRESET_ID = "manual:hdf-3:2800x2070";

export function isHdfMaterial(material: { id: string; label: string }) {
  return /^hdf-|хдф|двп|\bhdf\b/i.test(`${material.id} ${material.label}`);
}

// Свой декор на плите калькулятора: «ЛДСП 16 мм» белая и «ЛДСП 16 мм»
// дуб сонома — разные листы, даже если на сайте это одна позиция или
// декора на сайте нет. Ссылка детали тогда «presetId::декор:Название».
const DECOR_MARK = "::декор:";

export function withDecor(presetId: string, decor: string | null | undefined) {
  const name = (decor ?? "").replace(/\s+/g, " ").trim();
  return name
    ? `${splitDecor(presetId).presetId}${DECOR_MARK}${name}`
    : presetId;
}

export function splitDecor(raw: string) {
  const index = raw.indexOf(DECOR_MARK);
  return index === -1
    ? { presetId: raw, decor: "" }
    : {
        presetId: raw.slice(0, index),
        decor: raw.slice(index + DECOR_MARK.length).trim(),
      };
}

// Признак группы: артикул (или материал, если артикула нет), толщина и
// формат листа. Два выбора с одинаковым признаком — одна группа.
export function materialGroupIdentity(input: {
  article: string;
  thicknessMm: number | null;
  sheetWidth: number;
  sheetHeight: number;
  decor?: string;
}) {
  return [
    input.article.trim().toLocaleLowerCase("ru-RU") +
      (input.decor ? `#${input.decor.toLocaleLowerCase("ru-RU")}` : ""),
    input.thicknessMm ?? "",
    `${Math.round(input.sheetWidth)}x${Math.round(input.sheetHeight)}`,
  ].join("|");
}

// Материал из ссылки детали: точный выбор из каталога, а ХДФ из
// конструктора — любой ХДФ калькулятора, если ручного ХДФ нет.
// Ненайденная плита попадает в missing у planMaterialGroups.
export function resolveMaterialPresetId<
  Preset extends { id: string; materialId: string; label: string },
>(
  presetId: string | null | undefined,
  presets: Preset[],
  materials: Array<{ id: string; label: string }>,
) {
  if (!presetId) return null;
  presetId = splitDecor(presetId).presetId;
  if (presets.some((preset) => preset.id === presetId)) return presetId;
  if (/^manual:hdf/.test(presetId)) {
    const hdf = presets.find((preset) =>
      isHdfMaterial(
        materials.find((item) => item.id === preset.materialId) ?? {
          id: preset.materialId,
          label: preset.label,
        },
      ),
    );
    return hdf?.id ?? null;
  }
  return null;
}

// Подпись материала группы: «ЛДСП 16 мм · 2800 × 2070 мм» без приставки
// «Материал:» и без формата листа дважды.
export function materialGroupLabel(presetLabel: string, sheetLabel: string) {
  const name = presetLabel
    .replace(/^Материал:\s*/, "")
    .split(" · ")
    .filter((part) => part.trim() && part.trim() !== sheetLabel.trim())
    .join(" · ");
  return `${name} · ${sheetLabel}`;
}

// Буквы групп для ведомости цеха: «А», «Б», «В»…
export function groupLetter(index: number) {
  const letters = "АБВГДЕЖИКЛМНПРСТУФ";
  return letters[index] ?? String(index + 1);
}

type PresetLike = {
  id: string;
  label: string;
  sku: string;
  materialId: string;
  sheetPresetId: string;
};
type MaterialLike = { id: string; label: string; thicknessMm: number | null };
type SheetLike = { id: string; label: string; width: number; height: number };

export type MaterialGroupPlan<M, S> = {
  key: string;
  presetId: string | null;
  material: M;
  sheet: S;
  label: string;
  hdf: boolean;
};

// Группы раскроя заказа: основной материал и плиты, назначенные деталям
// (wanted — их выборы, в том числе ссылки конструктора). Плита, которой
// нет в каталоге, режется из основного материала. Выборы с одинаковым
// артикулом, толщиной и листом — одна группа.
export function planMaterialGroups<
  P extends PresetLike,
  M extends MaterialLike,
  S extends SheetLike,
>({
  main,
  wanted,
  presets,
  materials,
  sheets,
  fallbackSheet,
  plateFor = (_preset, material) => material,
}: {
  main: {
    material: M;
    sheet: S;
    article: string;
    label: string;
    presetId: string | null;
  };
  wanted: string[];
  presets: P[];
  materials: M[];
  sheets: S[];
  fallbackMaterial: M;
  fallbackSheet: S;
  // Цена плиты по цене листа из карточки товара.
  plateFor?: (preset: P, material: M, sheet: S) => M;
}) {
  const groups: Array<MaterialGroupPlan<M, S>> = [
    {
      key: MAIN_MATERIAL_GROUP,
      presetId: main.presetId,
      material: main.material,
      sheet: main.sheet,
      label: main.label,
      hdf: isHdfMaterial(main.material),
    },
  ];
  const keyByPreset = new Map<string, string>();
  // Выборы, для которых в калькуляторе нет плиты: заявку с ними не
  // отправить, иначе деталь ушла бы в распил из чужого материала.
  const missing: string[] = [];
  const keyByIdentity = new Map([
    [
      materialGroupIdentity({
        article: main.article,
        thicknessMm: main.material.thicknessMm,
        sheetWidth: main.sheet.width,
        sheetHeight: main.sheet.height,
      }),
      MAIN_MATERIAL_GROUP,
    ],
  ]);
  for (const raw of wanted) {
    if (keyByPreset.has(raw)) continue;
    const presetId = resolveMaterialPresetId(raw, presets, materials);
    const preset = presetId
      ? presets.find((item) => item.id === presetId)
      : undefined;
    if (!preset) {
      keyByPreset.set(raw, MAIN_MATERIAL_GROUP);
      missing.push(raw);
      continue;
    }
    const sheet =
      sheets.find((item) => item.id === preset.sheetPresetId) ?? fallbackSheet;
    const own = materials.find((item) => item.id === preset.materialId);
    const { decor } = splitDecor(raw);
    if (!own) {
      missing.push(raw);
      keyByPreset.set(raw, MAIN_MATERIAL_GROUP);
      continue;
    }
    const plate = plateFor(preset, own, sheet);
    const material = decor
      ? { ...plate, label: `${plate.label}, декор «${decor}»` }
      : plate;
    const identity = materialGroupIdentity({
      article: preset.sku || preset.id,
      thicknessMm: material.thicknessMm,
      sheetWidth: sheet.width,
      sheetHeight: sheet.height,
      decor,
    });
    const known = keyByIdentity.get(identity);
    if (known) {
      keyByPreset.set(raw, known);
      continue;
    }
    const key = decor ? `preset:${preset.id}#${decor}` : `preset:${preset.id}`;
    keyByIdentity.set(identity, key);
    keyByPreset.set(raw, key);
    groups.push({
      key,
      presetId: decor ? withDecor(preset.id, decor) : preset.id,
      material,
      sheet,
      label: decor
        ? `${decor} · ${materialGroupLabel(preset.label, sheet.label)}`
        : materialGroupLabel(preset.label, sheet.label),
      hdf: isHdfMaterial(material),
    });
  }
  return { groups, keyByPreset, missing };
}
