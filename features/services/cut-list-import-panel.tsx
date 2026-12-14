"use client";

import { useRef, useState } from "react";

import { ClipboardPaste, FileSpreadsheet, Upload } from "lucide-react";

import { BazisFilePreview } from "@/components/bazis/bazis-file-preview";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  cutListTemplateRows,
  parseCutListRows,
  decodeCutListFile,
  parseCutListText,
  type CutListImportResult,
  type ImportedDetail,
} from "@/features/services/cut-list-import";
import {
  groupDetailsByMaterial,
  type BazisImportResponse,
  type BazisMaterialGroup,
} from "@/features/services/bazis-import";
import {
  MODEL_FILE,
  MODEL_FILE_ACCEPT,
  PROGRAM_GUIDES,
  modelReadError,
  nativeProgram,
  type DesignProgram,
} from "@/features/bazis/model-file";
import type { MaterialMatch } from "@/features/services/bazis-material-match";
import { cn } from "@/lib/utils";
import {
  isBazisFile,
  withBazisAccept,
  withBazisExtension,
} from "@/lib/bazis-file";

type ImportMode = "append" | "replace";

export type ImportMaterialOption = {
  id: string;
  label: string;
  sheetLabel: string;
};

// Сопоставление материалов файла с материалами сайта. Без него детали
// уходили в калькулятор с материалом и форматом листа по умолчанию.
export type ImportMaterialMatching = {
  suggest: (group: BazisMaterialGroup) => MaterialMatch;
  // Подходящие по толщине и виду, лучшие первыми.
  ranked: (group: BazisMaterialGroup) => ImportMaterialOption[];
  all: ImportMaterialOption[];
  // Сменить материал калькулятора, не трогая детали.
  onSelect: (presetId: string) => void;
};

type CutListImportPanelProps = {
  onImport: (
    details: ImportedDetail[],
    mode: ImportMode,
    presetId?: string | null,
  ) => void;
  // Все материалы файла сразу, одной заявкой: у каждой группы свой
  // материал сайта и свой раскрой.
  onImportAll?: (
    groups: Array<{
      details: ImportedDetail[];
      presetId: string;
      // Название декора из файла, если плита сайта его не называет.
      decor?: string;
    }>,
    mode: ImportMode,
  ) => void;
  onProjectFile?: (file: File) => void;
  materialMatching?: ImportMaterialMatching;
};

const ALL_GROUPS_KEY = "\u0000all";

function pluralMaterials(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "материал"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "материала"
        : "материалов";
  return `${count} ${word}`;
}

function groupKey(group: BazisMaterialGroup) {
  return `${group.material}\u0000${group.thickness}`;
}

type GroupMaterialConfidence = MaterialMatch["confidence"] | "manual";

const matchHint: Record<GroupMaterialConfidence, string> = {
  manual: "выбрано вручную",
  code: "нашли по коду декора",
  name: "нашли по названию",
  thickness: "точно не нашли, подобрали по толщине, проверьте",
  none: "на сайте не нашли, выберите материал",
};

const pastePlaceholder = `Боковина\t720\t560\t2\t2Д
Полка\t564\t540\t3\t1Д
Фасад\t716\t396\t2\tкругом`;

async function readSpreadsheet(file: File): Promise<CutListImportResult> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (extension === "csv" || extension === "txt") {
    return parseCutListText(
      decodeCutListFile(new Uint8Array(await file.arrayBuffer())),
    );
  }

  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

  if (!firstSheet) {
    return { details: [], skippedLines: 0 };
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
    header: 1,
    raw: false,
    defval: "",
  });

  return parseCutListRows(
    rows.map((row) => row.map((cell) => String(cell ?? ""))),
  );
}

async function downloadTemplate() {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet(cutListTemplateRows);
  sheet["!cols"] = [
    { wch: 22 },
    ...cutListTemplateRows[0].slice(1).map(() => ({ wch: 9 })),
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Детали");
  XLSX.writeFile(workbook, "artisan-raskroy-shablon.xlsx");
}

async function readBazisProject(file: File): Promise<BazisImportResponse> {
  const body = new FormData();
  body.append("file", file);

  try {
    const response = await fetch("/api/bazis/parts", { method: "POST", body });
    return (await response.json()) as BazisImportResponse;
  } catch {
    return {
      ok: false,
      error: "Нет связи с сайтом. Попробуйте ещё раз.",
    };
  }
}

function formatGroupLabel(group: BazisMaterialGroup) {
  return `${group.material}${
    !group.thickness || group.material.includes(String(group.thickness))
      ? ""
      : `, ${group.thickness} мм`
  }`;
}

export function CutListImportPanel({
  onImport,
  onImportAll,
  onProjectFile,
  materialMatching,
}: CutListImportPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<ImportMode>("replace");
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [bazisChoice, setBazisChoice] = useState<{
    orderName: string;
    groups: BazisMaterialGroup[];
    source: "bazis" | "table";
  } | null>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);
  // Какой материал сайта выбран для каждого материала файла.
  const [groupMaterials, setGroupMaterials] = useState<
    Record<string, { presetId: string; confidence: GroupMaterialConfidence }>
  >({});
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null);
  const [bazisPreviewFile, setBazisPreviewFile] = useState<File | null>(null);
  // Открытая подсказка «как сохранить файл из программы».
  const [guide, setGuide] = useState<DesignProgram | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const prepareGroups = (groups: BazisMaterialGroup[]) => {
    if (!materialMatching) return {};

    const next = Object.fromEntries(
      groups.map((group) => {
        const match = materialMatching.suggest(group);
        return [
          groupKey(group),
          { presetId: match.presetId ?? "", confidence: match.confidence },
        ];
      }),
    );

    setGroupMaterials(next);
    setActiveGroupKey(null);
    return next;
  };

  const applyResult = (result: CutListImportResult) => {
    if (result.details.length === 0) {
      setFeedback({
        tone: "error",
        message:
          "Не нашли размеров. Нужны колонки: название, длина, ширина, количество, кромка.",
      });
      return;
    }

    const groups = groupDetailsByMaterial(result.details);

    if (groups.length > 1) {
      prepareGroups(groups);
      setBazisChoice({ orderName: "", groups, source: "table" });
      setFeedback(null);
      setText("");
      return;
    }

    onImport(result.details, mode);
    const pieces = result.details.reduce(
      (sum, detail) => sum + detail.quantity,
      0,
    );
    setFeedback({
      tone: "success",
      message: `Добавлено ${result.details.length} поз. (${pieces} дет.)${
        result.skippedLines > 0
          ? `, пропущено строк без размеров: ${result.skippedLines}`
          : ""
      }. Проверьте кромку и ориентацию ниже.`,
    });
    setText("");
  };

  const applyBazisGroup = (
    group: BazisMaterialGroup,
    groups: BazisMaterialGroup[],
    source: "bazis" | "table" = "bazis",
    materials: typeof groupMaterials = groupMaterials,
  ) => {
    const choice = materials[groupKey(group)];
    const presetId = materialMatching ? choice?.presetId || null : undefined;
    const presetLabel = presetId
      ? materialMatching?.all.find((option) => option.id === presetId)?.label
      : null;

    onImport(group.details, mode, presetId);
    setActiveGroupKey(groupKey(group));
    const others = groups.filter((item) => item !== group);
    const notes = [
      `${source === "bazis" ? "Из проекта Базиса" : "Из таблицы"}: ${formatGroupLabel(group)}, ${group.details.length} поз. (${group.pieces} дет.).`,
      presetLabel
        ? `Считаем на материале сайта: ${presetLabel}.`
        : materialMatching
          ? "Этого материала нет на сайте: выберите ему материал выше. Пока раскрой считается на материале и листе, выбранных в калькуляторе."
          : "",
      group.complexCount > 0
        ? `У ${group.complexCount} дет. вырезы или скругления: размер взят по габариту, проверьте.`
        : "",
      others.length > 0
        ? `Другие материалы проекта (${others
            .map(formatGroupLabel)
            .join(
              "; ",
            )}) считаются отдельно: выберите их выше, когда понадобится.`
        : "",
      onProjectFile && source === "bazis"
        ? "Файл проекта приложен к заявке."
        : "",
      "Проверьте материал, кромку и направление текстуры ниже.",
    ];

    setFeedback({ tone: "success", message: notes.filter(Boolean).join(" ") });
  };

  const applyAllGroups = (
    groups: BazisMaterialGroup[],
    source: "bazis" | "table",
  ) => {
    if (!onImportAll || !materialMatching) return;
    const unmatched = groups.filter(
      (group) => !groupMaterials[groupKey(group)]?.presetId,
    );
    if (unmatched.length > 0) {
      setFeedback({
        tone: "error",
        message: `Выберите материал сайта для: ${unmatched
          .map(formatGroupLabel)
          .join("; ")}.`,
      });
      return;
    }
    // Два декора на одной плите сайта (или плита подобрана только по
    // толщине) — декор из файла остаётся отдельной группой со своим листом.
    const usage = new Map<string, number>();
    for (const group of groups) {
      const id = groupMaterials[groupKey(group)].presetId;
      usage.set(id, (usage.get(id) ?? 0) + 1);
    }
    onImportAll(
      groups.map((group) => {
        const choice = groupMaterials[groupKey(group)];
        const keepDecor =
          (usage.get(choice.presetId) ?? 0) > 1 ||
          choice.confidence === "thickness" ||
          choice.confidence === "manual";
        return {
          details: group.details,
          presetId: choice.presetId,
          ...(keepDecor ? { decor: group.material } : {}),
        };
      }),
      mode,
    );
    setActiveGroupKey(ALL_GROUPS_KEY);
    const pieces = groups.reduce((sum, group) => sum + group.pieces, 0);
    setFeedback({
      tone: "success",
      message: [
        `${source === "bazis" ? "Из проекта Базиса" : "Из таблицы"} в одну заявку: ${pluralMaterials(groups.length)}, ${pieces} дет.`,
        "Каждый материал раскраивается на своих листах, декор детали виден под её названием.",
        onProjectFile && source === "bazis"
          ? "Файл проекта приложен к заявке."
          : "",
        "Проверьте кромку и направление текстуры ниже.",
      ]
        .filter(Boolean)
        .join(" "),
    });
  };

  const handleBazisFile = async (file: File) => {
    setIsReadingFile(true);
    const result = await readBazisProject(file);
    setIsReadingFile(false);

    if (!result.ok) {
      setBazisChoice(null);
      setFeedback({ tone: "error", message: result.error });
      return;
    }

    onProjectFile?.(file);
    setBazisPreviewFile(file);
    const materials = prepareGroups(result.groups);

    if (result.groups.length > 1) {
      setBazisChoice({
        orderName: result.orderName,
        groups: result.groups,
        source: "bazis",
      });
      setFeedback(null);
      return;
    }

    // Один материал: при сопоставлении всё равно показываем карточку,
    // чтобы было видно, на каком материале сайта считаем.
    setBazisChoice(
      materialMatching
        ? {
            orderName: result.orderName,
            groups: result.groups,
            source: "bazis",
          }
        : null,
    );
    applyBazisGroup(result.groups[0], result.groups, "bazis", materials);
  };

  // 3D-модель из SketchUp, Pro100 и др.: детали берём из досок модели,
  // показываем тот же вид сборки, что для Базиса.
  const handleModelFile = async (file: File) => {
    setIsReadingFile(true);
    try {
      const { readModelProject, modelProjectDetails } =
        await import("@/features/bazis/model-import");
      const project = await readModelProject(file);
      setBazisPreviewFile(file);
      // Материалы модели сопоставляем с материалами сайта так же, как у
      // Базиса: даже один материал выбирается по названию, а не остаётся
      // прежним.
      const groups = groupDetailsByMaterial(modelProjectDetails(project));
      const materials = prepareGroups(groups);

      if (groups.length > 1) {
        setBazisChoice({
          orderName: project.orderName,
          groups,
          source: "table",
        });
        setFeedback(null);
        return;
      }

      setBazisChoice(
        materialMatching
          ? { orderName: project.orderName, groups, source: "table" }
          : null,
      );
      applyBazisGroup(groups[0], groups, "table", materials);
    } catch (error) {
      // Прежний макет убираем: он от другого файла.
      setBazisPreviewFile(null);
      setBazisChoice(null);
      setFeedback({
        tone: "error",
        message: modelReadError(file.name, error),
      });
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;

    // Рабочий файл SketchUp или PRO100: сайт его не читает, показываем,
    // как сохранить проект, вместо общей ошибки.
    const native = nativeProgram(file.name);

    if (native) {
      setGuide(native);
      setFeedback({
        tone: "error",
        message: `Файл «${file.name}» открывает только ${PROGRAM_GUIDES[native].title}. Выше написано, что загрузить, чтобы сайт прочитал проект.`,
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setGuide(null);

    if (MODEL_FILE.test(file.name)) {
      await handleModelFile(file);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    if (await isBazisFile(file)) {
      await handleBazisFile(await withBazisExtension(file));
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    try {
      setBazisChoice(null);
      applyResult(await readSpreadsheet(file));
    } catch {
      setFeedback({
        tone: "error",
        message:
          "Не получилось прочитать файл. Сохраните его как .xlsx или .csv, либо скопируйте строки и вставьте их сюда.",
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="mt-3.5 rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:mt-5 sm:p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            Есть готовый список деталей?
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Загрузите проект из Базиса, PRO100 или SketchUp либо таблицу Excel —
            детали появятся сами
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="text-[var(--muted)]">Что загружать из:</span>
            {(Object.keys(PROGRAM_GUIDES) as DesignProgram[]).map((program) => (
              <button
                key={program}
                type="button"
                aria-expanded={guide === program}
                onClick={() =>
                  setGuide((current) => (current === program ? null : program))
                }
                className={cn(
                  "border px-2.5 py-1 font-medium transition",
                  guide === program
                    ? "border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]"
                    : "border-[color:var(--line)] text-[var(--foreground)] hover:border-[color:var(--line-strong)]",
                )}
              >
                {PROGRAM_GUIDES[program].title}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
          <Button
            variant="secondary"
            onClick={() => setIsOpen((current) => !current)}
            className="w-full px-3 text-[13px] whitespace-nowrap sm:w-auto sm:px-5 sm:text-sm"
          >
            <ClipboardPaste className="size-4" />
            Вставить список
          </Button>
          <Button
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={isReadingFile}
            className="w-full px-3 text-[13px] whitespace-nowrap sm:w-auto sm:px-5 sm:text-sm"
          >
            <Upload className="size-4" />
            {isReadingFile ? "Читаем файл…" : "Загрузить файл"}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={withBazisAccept(
              `.xlsx,.xls,.csv,.txt,.b3d,${MODEL_FILE_ACCEPT}`,
            )}
            className="hidden"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </div>
      </div>

      {guide ? (
        <div className="mt-3 border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2.5 text-[13px] leading-5 text-[var(--foreground)]">
          <p className="font-semibold">
            {PROGRAM_GUIDES[guide].title}: что загружать
          </p>
          <ol className="mt-1 grid list-decimal gap-1 pl-5">
            {PROGRAM_GUIDES[guide].steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="mt-1 text-[var(--muted)]">
            {PROGRAM_GUIDES[guide].note}
          </p>
        </div>
      ) : null}

      {bazisPreviewFile ? (
        <div className="mt-3">
          <BazisFilePreview file={bazisPreviewFile} />
        </div>
      ) : null}

      {bazisChoice ? (
        <div className="mt-3 grid gap-2">
          <p className="text-[13px] font-medium text-[var(--foreground)]">
            {bazisChoice.orderName
              ? `Проект «${bazisChoice.orderName}»: `
              : bazisChoice.source === "table"
                ? "В таблице "
                : "В проекте "}
            {bazisChoice.groups.length > 1
              ? onImportAll && materialMatching
                ? "несколько материалов. Их можно раскроить все сразу одной заявкой или по одному."
                : "несколько материалов. Калькулятор считает один материал за раз, выберите, с какого начать."
              : "один материал."}
            {materialMatching
              ? " Каждый материал раскраивается на свой лист: проверьте, какой материал сайта ему соответствует."
              : ""}
          </p>
          {bazisChoice.groups.length > 1 && onImportAll && materialMatching ? (
            <Button
              variant={
                activeGroupKey === ALL_GROUPS_KEY ? "secondary" : "accent"
              }
              onClick={() =>
                applyAllGroups(bazisChoice.groups, bazisChoice.source)
              }
              className="justify-self-start"
            >
              {activeGroupKey === ALL_GROUPS_KEY
                ? "Все материалы в заявке"
                : `Раскроить все ${pluralMaterials(bazisChoice.groups.length)} одной заявкой`}
            </Button>
          ) : null}
          <div className="grid gap-1.5 sm:grid-cols-2">
            {bazisChoice.groups.map((group) => {
              const key = groupKey(group);
              const choice = groupMaterials[key];
              const isActive = activeGroupKey === key;
              const chosenOption = choice?.presetId
                ? materialMatching?.all.find(
                    (option) => option.id === choice.presetId,
                  )
                : undefined;
              const ranked = materialMatching?.ranked(group) ?? [];
              const rankedIds = new Set(ranked.map((option) => option.id));
              const rest =
                materialMatching?.all.filter(
                  (option) => !rankedIds.has(option.id),
                ) ?? [];
              const selectId = `import-material-${key.replace(/[^\p{L}\p{N}]+/gu, "-")}`;

              return (
                <div
                  key={key}
                  className={cn(
                    "grid gap-2 border bg-[var(--surface-strong)] px-3 py-2 text-[13px]",
                    isActive
                      ? "border-[var(--accent)]"
                      : "border-[color:var(--line)]",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block font-semibold text-[var(--foreground)]">
                        {formatGroupLabel(group)}
                      </span>
                      <span className="block text-[12px] text-[var(--muted)]">
                        {group.pieces} дет.,{" "}
                        {group.areaM2.toLocaleString("ru-RU")} м²
                      </span>
                    </div>
                    <Button
                      variant={isActive ? "secondary" : "accent"}
                      onClick={() =>
                        applyBazisGroup(
                          group,
                          bazisChoice.groups,
                          bazisChoice.source,
                        )
                      }
                      className="shrink-0"
                    >
                      {isActive ? "Считаем" : "Раскроить"}
                    </Button>
                  </div>

                  {materialMatching ? (
                    <div className="grid gap-1">
                      <label
                        htmlFor={selectId}
                        className="text-[11px] text-[var(--muted)]"
                      >
                        Материал на сайте
                        {choice ? ` (${matchHint[choice.confidence]})` : ""}
                      </label>
                      <select
                        id={selectId}
                        value={choice?.presetId ?? ""}
                        onChange={(event) => {
                          const presetId = event.target.value;
                          setGroupMaterials((current) => ({
                            ...current,
                            [key]: {
                              presetId,
                              confidence: presetId ? "manual" : "none",
                            },
                          }));
                          if (isActive && presetId) {
                            materialMatching.onSelect(presetId);
                          }
                          // Материал сменили после «Раскроить все»: детали
                          // нужно отправить в калькулятор заново.
                          if (activeGroupKey === ALL_GROUPS_KEY) {
                            setActiveGroupKey(null);
                          }
                        }}
                        className={cn(
                          "h-9 w-full min-w-0 border bg-[var(--surface)] px-2 text-[12px] text-[var(--foreground)]",
                          choice?.confidence === "none" ||
                            choice?.confidence === "thickness"
                            ? "border-[var(--accent)]"
                            : "border-[color:var(--line)]",
                        )}
                      >
                        <option value="">Не выбран</option>
                        {ranked.length > 0 ? (
                          <optgroup label="Подходят по толщине">
                            {ranked.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.label}
                              </option>
                            ))}
                          </optgroup>
                        ) : null}
                        {rest.length > 0 ? (
                          <optgroup label="Все материалы">
                            {rest.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.label}
                              </option>
                            ))}
                          </optgroup>
                        ) : null}
                      </select>
                      {chosenOption?.sheetLabel ? (
                        <span className="text-[11px] text-[var(--muted)]">
                          Раскрой на листе {chosenOption.sheetLabel}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {isOpen ? (
        <div className="mt-3 grid gap-2.5">
          <Textarea
            className="min-h-[132px] font-mono text-[12px] sm:text-[13px]"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={pastePlaceholder}
            aria-label="Список деталей"
          />
          <p className="text-[11px] leading-4.5 text-[var(--muted)]">
            Порядок колонок: название, длина вдоль текстуры, ширина, количество,
            кромка. Кромку можно писать как «2Д», «1Д 1Ш», «кругом» или четырьмя
            колонками Д1 Д2 Ш1 Ш2 (1 есть, 0 нет).
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-1.5 text-[12px]">
              {(
                [
                  ["replace", "Заменить список"],
                  ["append", "Добавить к списку"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  aria-pressed={mode === value}
                  className={cn(
                    "border px-2.5 py-1.5 transition",
                    mode === value
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border-[color:var(--line)] bg-[var(--surface-strong)] text-[var(--muted)]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button
              variant="accent"
              onClick={() => applyResult(parseCutListText(text))}
              disabled={!text.trim()}
              className="w-full sm:w-auto"
            >
              Разобрать детали
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] leading-4.5 text-[var(--muted)] sm:text-[12px]">
        <button
          type="button"
          onClick={() => void downloadTemplate()}
          className="inline-flex items-center gap-1.5 text-[var(--foreground)] underline underline-offset-2"
        >
          <FileSpreadsheet className="size-3.5" />
          Скачать шаблон Excel
        </button>
        <a
          href="#cut-request-form"
          className="text-[var(--foreground)] underline underline-offset-2"
        >
          Есть фото списка или другой файл? Прикрепите к заявке
        </a>
      </div>

      {feedback ? (
        <p
          role="status"
          className={cn(
            "mt-2.5 border px-3 py-2 text-[12px] leading-5",
            feedback.tone === "success"
              ? "border-[rgba(55,131,82,0.2)] bg-[rgba(55,131,82,0.08)] text-[#7cc49a]"
              : "border-[rgba(185,88,45,0.18)] bg-[rgba(185,88,45,0.08)] text-[var(--accent)]",
          )}
        >
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
