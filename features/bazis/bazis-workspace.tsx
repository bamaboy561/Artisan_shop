"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Plus, Scissors, Trash2, Upload, X } from "lucide-react";

import { DownloadCsvButton } from "@/components/admin/download-csv-button";
import { BazisViewer } from "@/components/bazis/bazis-viewer";
import { guessDecorColor } from "@/features/bazis/decor-color";
import { DrillingSummary } from "@/features/bazis/drilling-summary";
import {
  BAZIS_WORKSPACE_KEY,
  CALCULATOR_DRAFT_KEY,
  CALCULATOR_PRESET_HANDOFF_KEY,
  toBazisPartInfo,
  type BazisViewProject,
  type BazisViewResponse,
} from "@/features/bazis/project-view";
import {
  MODEL_FILE_ACCEPT,
  isModelFile,
  nativeFileMessage,
} from "@/features/bazis/model-file";
import { describeEdgedSides } from "@/features/bazis/part-groups";
import { BAZIS_FILE_ACCEPT, withBazisExtension } from "@/lib/bazis-file";

// Строка списка деталей. panelIndexes связывает её с деталями макета:
// удалили строку, детали пропали с макета.
type Row = {
  id: string;
  name: string;
  length: string;
  width: string;
  quantity: string;
  material: number;
  edgedLengthSides: number;
  edgedWidthSides: number;
  complexContour: boolean;
  textured: boolean;
  panelIndexes: number[];
};

const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 2,
});

const inputClassName =
  "h-9 w-full min-w-0 border border-[color:var(--line)] bg-[var(--surface-strong)] px-2 text-sm text-[var(--foreground)] outline-none focus:border-[color:var(--accent)]";

function toNumber(value: string) {
  const parsed = Number.parseFloat(value.replace(",", "."));

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function buildRows(project: BazisViewProject): Row[] {
  const rows = new Map<string, Row>();

  project.panels.forEach((panel, index) => {
    const key = JSON.stringify([
      panel.name,
      panel.material,
      panel.thickness,
      panel.length,
      panel.width,
      panel.edgedLengthSides,
      panel.edgedWidthSides,
      panel.complexContour,
      panel.textured,
    ]);
    const existing = rows.get(key);

    if (existing) {
      existing.panelIndexes.push(index);
      existing.quantity = String(existing.panelIndexes.length);
    } else {
      rows.set(key, {
        id: `row-${index}`,
        name: panel.name,
        length: String(panel.length),
        width: String(panel.width),
        quantity: "1",
        material: panel.material,
        edgedLengthSides: Math.min(panel.edgedLengthSides, 2),
        edgedWidthSides: Math.min(panel.edgedWidthSides, 2),
        complexContour: panel.complexContour,
        textured: panel.textured,
        panelIndexes: [index],
      });
    }
  });

  return [...rows.values()].sort(
    (left, right) =>
      left.material - right.material ||
      toNumber(right.length) * toNumber(right.width) -
        toNumber(left.length) * toNumber(left.width),
  );
}

// Больше этого в хранилище браузера не кладём: проект останется открыт,
// но после закрытия страницы его придётся загрузить заново.
const MAX_SAVED_CHARS = 3_000_000;

export function BazisWorkspace({
  catalogBoards,
}: {
  catalogBoards: Array<{ id: string; label: string }>;
}) {
  const [project, setProject] = useState<BazisViewProject | null>(null);
  const [materials, setMaterials] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [highlight, setHighlight] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [restored, setRestored] = useState(false);
  const storageReady = useRef(false);

  // Возвращаем проект с правками, если клиент уже открывал его в этом
  // браузере.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BAZIS_WORKSPACE_KEY);
      const saved = raw
        ? (JSON.parse(raw) as {
            project?: BazisViewProject;
            materials?: string[];
            rows?: Row[];
            fileName?: string;
          })
        : null;

      if (
        saved?.project &&
        Array.isArray(saved.project.panels) &&
        Array.isArray(saved.materials) &&
        Array.isArray(saved.rows)
      ) {
        // Хранилище браузера доступно только после гидратации.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setProject(saved.project);
        setMaterials(saved.materials);
        setRows(saved.rows);
        setFileName(String(saved.fileName ?? ""));
        setRestored(true);
      }
    } catch {
      // Сохранённый проект испорчен или хранилище закрыто: начинаем с нуля.
    }

    storageReady.current = true;
  }, []);

  useEffect(() => {
    if (!storageReady.current) return;

    const timer = window.setTimeout(() => {
      try {
        if (!project) {
          window.localStorage.removeItem(BAZIS_WORKSPACE_KEY);
          return;
        }

        const payload = JSON.stringify({ project, materials, rows, fileName });

        if (payload.length <= MAX_SAVED_CHARS) {
          window.localStorage.setItem(BAZIS_WORKSPACE_KEY, payload);
        } else {
          window.localStorage.removeItem(BAZIS_WORKSPACE_KEY);
        }
      } catch {
        // Хранилище недоступно или переполнено: работаем без сохранения.
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [fileName, materials, project, rows]);

  function closeProject() {
    setProject(null);
    setMaterials([]);
    setRows([]);
    setHighlight(null);
    setFileName("");
    setRestored(false);
    setError("");
  }

  // Цвет деталей на макете подбираем по названию материала.
  const toneColors = useMemo(
    () => materials.map((name) => guessDecorColor(name)),
    [materials],
  );

  async function openFile(picked: File) {
    setLoading(true);
    setError("");

    try {
      // Рабочий файл SketchUp или PRO100 сайт не читает: объясняем, как
      // сохранить проект.
      const nativeMessage = nativeFileMessage(picked.name);

      if (nativeMessage) {
        setError(nativeMessage);
        return;
      }

      // 3D-модель из SketchUp, PRO100 и др. читаем прямо в браузере.
      if (isModelFile(picked)) {
        const { readModelProject } =
          await import("@/features/bazis/model-import");
        let model: BazisViewProject;

        try {
          model = await readModelProject(picked);
        } catch (reason) {
          setError(
            reason instanceof Error && /детал/.test(reason.message)
              ? reason.message
              : "Не получилось прочитать модель. Сохраните её из программы как .obj или .dae и загрузите снова.",
          );
          return;
        }

        setProject(model);
        setMaterials(model.materials);
        setRows(buildRows(model));
        setHighlight(null);
        setFileName(picked.name);
        setRestored(false);
        return;
      }

      const file = await withBazisExtension(picked);
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/bazis/project", {
        method: "POST",
        body,
      });
      const result = (await response.json()) as BazisViewResponse;

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setProject(result.project);
      setMaterials(result.project.materials);
      setRows(buildRows(result.project));
      setHighlight(null);
      setFileName(file.name);
      setRestored(false);
    } catch {
      setError("Не получилось отправить файл. Проверьте интернет и повторите.");
    } finally {
      setLoading(false);
    }
  }

  const updateRow = (id: string, patch: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );

  // Макет показывает детали тех строк, что остались в списке, и красит их
  // по материалу, выбранному в строке. Если размер в строке поменяли,
  // деталь на макете растягивается от своего угла до нового размера.
  const boxes = useMemo(() => {
    if (!project) return [];

    return rows.flatMap((row) =>
      row.panelIndexes.map((index) => {
        const panel = project.panels[index];
        const length = toNumber(row.length) || panel.length;
        const width = toNumber(row.width) || panel.width;
        const lengthAlongX = panel.box.lengthAlongX;

        return {
          ...panel.box,
          sizeX: lengthAlongX ? length : width,
          sizeY: lengthAlongX ? width : length,
          thickness: panel.thickness,
          tone: row.material,
          // В карточке детали — данные строки с правками клиента.
          info: {
            ...toBazisPartInfo(panel, materials),
            name: row.name || panel.name,
            material: materials[row.material],
            length,
            width,
            edges: describeEdgedSides(
              row.edgedLengthSides,
              row.edgedWidthSides,
            ),
          },
        };
      }),
    );
  }, [materials, project, rows]);

  // Скреплённые пары деталей в номерах деталей макета: удалённые из списка
  // детали на макете пропали, их пары тоже.
  const joints = useMemo(() => {
    if (!project?.joints) return undefined;

    const boxIndex = new Map<number, number>();

    rows
      .flatMap((row) => row.panelIndexes)
      .forEach((panelIndex, index) => boxIndex.set(panelIndex, index));

    return project.joints.flatMap(([a, b]) => {
      const left = boxIndex.get(a);
      const right = boxIndex.get(b);

      return left !== undefined && right !== undefined ? [[left, right]] : [];
    });
  }, [project, rows]);

  const materialStats = materials.map((name, index) => {
    const own = rows.filter((row) => row.material === index);

    return {
      name,
      index,
      pieces: own.reduce((sum, row) => sum + toNumber(row.quantity), 0),
      area: own.reduce(
        (sum, row) =>
          sum +
          (toNumber(row.length) *
            toNumber(row.width) *
            toNumber(row.quantity)) /
            1_000_000,
        0,
      ),
    };
  });

  const csv = useMemo(() => {
    const cell = (value: string | number) =>
      `"${String(value).replaceAll('"', '""')}"`;

    return [
      [
        "Деталь",
        "Длина, мм",
        "Ширина, мм",
        "Кол-во",
        "Материал",
        "Кромка по длине, сторон",
        "Кромка по ширине, сторон",
      ],
      ...rows.map((row) => [
        row.name,
        row.length,
        row.width,
        row.quantity,
        materials[row.material] ?? "",
        row.edgedLengthSides,
        row.edgedWidthSides,
      ]),
    ]
      .map((line) => line.map(cell).join(";"))
      .join("\n");
  }, [materials, rows]);

  // Передаём детали одного материала в калькулятор распила через его
  // сохранённый черновик и открываем калькулятор.
  function sendToCalculator(materialIndex: number) {
    const details = rows
      .filter(
        (row) =>
          row.material === materialIndex &&
          toNumber(row.length) > 0 &&
          toNumber(row.width) > 0 &&
          toNumber(row.quantity) > 0,
      )
      .map((row, index) => ({
        id: `bazis-${Date.now()}-${index}`,
        title: row.name.slice(0, 120) || "Деталь",
        width: String(Math.round(toNumber(row.length))),
        height: String(Math.round(toNumber(row.width))),
        quantity: String(Math.round(toNumber(row.quantity))),
        edgedSides: [
          ...["top", "bottom"].slice(0, row.edgedLengthSides),
          ...["right", "left"].slice(0, row.edgedWidthSides),
        ],
        // Деталь с текстурой в Базисе нельзя поворачивать при раскрое.
        orientationMode: row.textured ? "fixed" : "free",
      }));

    if (details.length === 0) {
      setError("У этого материала нет деталей с размерами.");
      return;
    }

    try {
      const saved = window.localStorage.getItem(CALCULATOR_DRAFT_KEY);
      const contact = saved
        ? ((JSON.parse(saved) as { contact?: unknown }).contact ?? {})
        : {};

      window.localStorage.setItem(
        CALCULATOR_DRAFT_KEY,
        JSON.stringify({
          details,
          contact,
          savedAt: new Date().toISOString(),
        }),
      );

      // Если материал выбран из каталога, калькулятор сразу подставит эту
      // плиту.
      const board = catalogBoards.find(
        (item) => item.label === (materials[materialIndex] ?? "").trim(),
      );

      if (board) {
        window.localStorage.setItem(CALCULATOR_PRESET_HANDOFF_KEY, board.id);
      } else {
        window.localStorage.removeItem(CALCULATOR_PRESET_HANDOFF_KEY);
      }

      window.location.assign("/calculator#cut-calculator");
    } catch {
      setError(
        "Браузер не дал сохранить список. Скачайте его для Excel и вставьте в калькулятор.",
      );
    }
  }

  return (
    <div className="grid gap-5">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-[20px] border-2 border-dashed border-[color:var(--line)] bg-[var(--surface-strong)] px-4 py-8 text-center transition hover:border-[color:var(--accent)]">
        <Upload className="size-6 text-[var(--accent)]" />
        <span className="text-base font-semibold text-[var(--foreground)]">
          {loading
            ? "Читаем проект..."
            : project
              ? "Открыть другой проект"
              : "Выберите проект: Базис (.b3d), SketchUp или PRO100 (.dae, .obj, .3ds)"}
        </span>
        <span className="text-xs text-[var(--muted)]">
          {fileName
            ? `Открыт: ${fileName}`
            : "До 4 МБ. Копия файла хранится у нас 2 дня, чтобы менеджер мог помочь, потом удаляется"}
        </span>
        <input
          type="file"
          accept={`${BAZIS_FILE_ACCEPT},${MODEL_FILE_ACCEPT}`}
          className="sr-only"
          disabled={loading}
          onChange={(event) => {
            const file = event.target.files?.[0];

            if (file) void openFile(file);
            event.target.value = "";
          }}
        />
      </label>

      {error ? (
        <p
          role="alert"
          className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}

      {project ? (
        <>
          <section className="grid gap-3 bg-[var(--surface-strong)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-[var(--foreground)]">
                {project.orderName || "Проект"}: макет
              </h2>
              <button
                type="button"
                onClick={closeProject}
                className="inline-flex h-9 items-center justify-center gap-2 border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 text-sm font-medium text-[var(--foreground)] transition hover:border-[color:var(--line-strong)]"
              >
                <X className="size-4" />
                Закрыть проект
              </button>
            </div>
            {restored ? (
              <p className="border border-[color:var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)]">
                Открыт проект, с которым вы работали в прошлый раз, вместе с
                вашими правками. Он хранится только в этом браузере.
              </p>
            ) : null}
            <BazisViewer
              boxes={boxes}
              joints={joints}
              highlightTone={highlight}
              toneColors={toneColors}
            />
            <p className="text-xs text-[var(--muted)]">
              Цвет деталей примерный: он подобран по названию материала.
            </p>
          </section>

          <section className="grid gap-3 bg-[var(--surface-strong)] p-4 sm:p-5">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              Материалы
            </h2>
            <p className="text-sm text-[var(--muted)]">
              Материал можно заменить: начните вводить название плиты из нашего
              каталога или впишите своё.
            </p>
            <datalist id="bazis-catalog-boards">
              {catalogBoards.map((board) => (
                <option key={board.id} value={board.label} />
              ))}
            </datalist>
            <div className="grid gap-3">
              {materialStats.map((material) => (
                <div
                  key={material.index}
                  className="grid gap-2 border border-[color:var(--line)] p-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:items-center"
                >
                  <input
                    value={material.name}
                    list="bazis-catalog-boards"
                    aria-label={`Материал ${material.index + 1}`}
                    className={inputClassName}
                    onChange={(event) =>
                      setMaterials((current) =>
                        current.map((name, index) =>
                          index === material.index ? event.target.value : name,
                        ),
                      )
                    }
                  />
                  <p className="text-sm whitespace-nowrap text-[var(--muted)]">
                    {numberFormatter.format(material.pieces)} дет. ·{" "}
                    {numberFormatter.format(material.area)} м²
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setHighlight((current) =>
                        current === material.index ? null : material.index,
                      )
                    }
                    aria-pressed={highlight === material.index}
                    className={`inline-flex h-9 items-center justify-center gap-2 border px-3 text-sm font-medium transition ${highlight === material.index ? "border-[color:var(--accent)] bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "border-[color:var(--line)] bg-[var(--surface-strong)] text-[var(--foreground)] hover:border-[color:var(--line-strong)]"}`}
                  >
                    <Eye className="size-4" />
                    {highlight === material.index
                      ? "Показать все"
                      : "Показать на макете"}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendToCalculator(material.index)}
                    disabled={material.pieces === 0}
                    className="inline-flex h-9 items-center justify-center gap-2 bg-[#252b29] px-3 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)] disabled:opacity-40"
                  >
                    <Scissors className="size-4" />
                    Рассчитать раскрой
                  </button>
                </div>
              ))}
            </div>
            <p className="text-xs text-[var(--muted)]">
              «Рассчитать раскрой» открывает калькулятор с деталями этого
              материала. Плита из нашего каталога подставится сама, кромку
              выберите уже там.
            </p>
          </section>

          <section className="grid gap-3 bg-[var(--surface-strong)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-[var(--foreground)]">
                Детали: {rows.length} строк
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setRows((current) => [
                      ...current,
                      {
                        id: `new-${Date.now()}`,
                        name: "Новая деталь",
                        length: "",
                        width: "",
                        quantity: "1",
                        material: 0,
                        edgedLengthSides: 0,
                        edgedWidthSides: 0,
                        complexContour: false,
                        textured: false,
                        panelIndexes: [],
                      },
                    ])
                  }
                  className="inline-flex h-11 items-center justify-center gap-2 border border-[color:var(--line)] bg-[var(--surface-strong)] px-4 text-sm font-medium text-[var(--foreground)] transition hover:border-[color:var(--line-strong)]"
                >
                  <Plus className="size-4" />
                  Добавить деталь
                </button>
                <DownloadCsvButton
                  csvContent={csv}
                  fileName="bazis-detali.csv"
                />
              </div>
            </div>
            <p className="text-sm text-[var(--muted)]">
              Размеры указаны для готовой детали. Всё в списке можно править:
              название, размеры, количество, материал и кромку. Новый размер
              сразу виден на макете: деталь меняется от своего угла, соседние
              детали остаются на месте.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-sm">
                <thead>
                  <tr className="bg-[var(--surface)] text-left text-xs text-[var(--muted)]">
                    {[
                      "Деталь",
                      "Длина, мм",
                      "Ширина, мм",
                      "Кол-во",
                      "Материал",
                      "Кромка по длине",
                      "Кромка по ширине",
                      "",
                    ].map((heading, index) => (
                      <th key={index} className="px-2 py-2 font-medium">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-[color:var(--line)]"
                    >
                      <td className="min-w-60 px-1 py-1.5">
                        <input
                          value={row.name}
                          aria-label="Название детали"
                          className={inputClassName}
                          onChange={(event) =>
                            updateRow(row.id, { name: event.target.value })
                          }
                        />
                        {row.complexContour ? (
                          <span className="mt-0.5 block text-[11px] text-[var(--accent)]">
                            Сложный контур: размер по габариту
                          </span>
                        ) : null}
                      </td>
                      {(["length", "width", "quantity"] as const).map(
                        (field) => (
                          <td key={field} className="w-24 px-1 py-1.5">
                            <input
                              value={row[field]}
                              inputMode="decimal"
                              aria-label={
                                field === "length"
                                  ? "Длина"
                                  : field === "width"
                                    ? "Ширина"
                                    : "Количество"
                              }
                              className={inputClassName}
                              onChange={(event) =>
                                updateRow(row.id, {
                                  [field]: event.target.value,
                                })
                              }
                            />
                          </td>
                        ),
                      )}
                      <td className="min-w-44 px-1 py-1.5">
                        <select
                          value={row.material}
                          aria-label="Материал детали"
                          className={inputClassName}
                          onChange={(event) =>
                            updateRow(row.id, {
                              material: Number(event.target.value),
                            })
                          }
                        >
                          {materials.map((name, index) => (
                            <option key={index} value={index}>
                              {name || `Материал ${index + 1}`}
                            </option>
                          ))}
                        </select>
                      </td>
                      {(["edgedLengthSides", "edgedWidthSides"] as const).map(
                        (field) => (
                          <td key={field} className="w-32 px-1 py-1.5">
                            <select
                              value={row[field]}
                              aria-label={
                                field === "edgedLengthSides"
                                  ? "Кромка по длине"
                                  : "Кромка по ширине"
                              }
                              className={inputClassName}
                              onChange={(event) =>
                                updateRow(row.id, {
                                  [field]: Number(event.target.value),
                                })
                              }
                            >
                              <option value={0}>нет</option>
                              <option value={1}>1 сторона</option>
                              <option value={2}>2 стороны</option>
                            </select>
                          </td>
                        ),
                      )}
                      <td className="w-10 px-1 py-1.5">
                        <button
                          type="button"
                          aria-label={`Удалить деталь ${row.name}`}
                          title="Удалить"
                          onClick={() =>
                            setRows((current) =>
                              current.filter((item) => item.id !== row.id),
                            )
                          }
                          className="grid size-9 place-items-center text-[var(--muted)] transition hover:text-red-700"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <DrillingSummary drilling={project.drilling} />

          {project.hardware.length > 0 ? (
            <section className="grid gap-3 bg-[var(--surface-strong)] p-4 sm:p-5">
              <h2 className="text-xl font-semibold text-[var(--foreground)]">
                Фурнитура в проекте
              </h2>
              <ul className="grid gap-1 text-sm text-[var(--foreground)] sm:grid-cols-2">
                {project.hardware.map((item) => (
                  <li
                    key={item.name}
                    className="flex justify-between gap-3 border-b border-[color:var(--line)] py-1.5"
                  >
                    <span>{item.name}</span>
                    <span className="font-semibold whitespace-nowrap">
                      {item.quantity} шт.
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
