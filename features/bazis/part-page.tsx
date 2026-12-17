import { PartLocator } from "@/features/bazis/part-locator";
import {
  toBazisViewProject,
  type BazisViewProject,
} from "@/features/bazis/project-view";
import { orderedBazisFiles } from "@/features/production/giblab-orders";
import { parseBazisProject } from "@/lib/bazis-b3d";
import { readRequestFileBytes } from "@/lib/server/request-file-content";
import { getRequestDetailById } from "@/lib/server/request-inbox";

// Общее для страниц детали: по ссылке с этикетки сайта (/d/…) и по коду с
// этикетки GibLab (/dg).
export type PartPageResult =
  | { project: BazisViewProject; panelIndex: number }
  | "expired"
  | "no-bazis"
  | null;

export async function loadBazisViewProject(requestId: string, fileId: string) {
  const request = await getRequestDetailById(requestId);
  const file = request?.files.find((item) => item.id === fileId);

  if (!file || !/\.b3d$/i.test(file.fileName)) {
    return null;
  }

  const bytes = await readRequestFileBytes(file.fileUrl);

  return bytes ? toBazisViewProject(parseBazisProject(bytes)) : null;
}

export type OrderBazisFile = {
  id: string;
  fileName: string;
  // null — файл не прочитался или его уже удалили из заявки.
  project: BazisViewProject | null;
};

// Все файлы Базиса заявки по порядку. firstIds — порядок, с которым печатали
// этикетки (номер файла в позиции «2-5»): эти файлы идут первыми, даже если
// какой-то уже удалили, остальные — следом в порядке загрузки.
export async function loadOrderBazisProjects(
  requestId: string,
  firstIds: string[] = [],
): Promise<OrderBazisFile[]> {
  const request = await getRequestDetailById(requestId);

  if (!request) {
    return [];
  }

  const ordered = orderedBazisFiles(request.files);
  const byId = new Map(ordered.map((file) => [file.id, file]));
  const ids = [...new Set([...firstIds, ...ordered.map((file) => file.id)])];

  return Promise.all(
    ids.map(async (id) => {
      const file = byId.get(id);

      if (!file) {
        return { id, fileName: "", project: null };
      }

      try {
        const bytes = await readRequestFileBytes(file.fileUrl);

        return {
          id,
          fileName: file.fileName,
          project: bytes ? toBazisViewProject(parseBazisProject(bytes)) : null,
        };
      } catch (error) {
        console.error("[bazis:order-file]", error);
        return { id, fileName: file.fileName, project: null };
      }
    }),
  );
}

export type PartChoice = {
  href: string;
  fileLabel: string;
  name: string;
  size: string;
};

// Одна позиция с этикетки нашлась в нескольких файлах заказа: сборщик
// выбирает деталь по названию и размерам.
export function PartChoiceView({
  position,
  choices,
}: {
  position: string;
  choices: PartChoice[];
}) {
  return (
    <div className="theme-walnut min-h-svh bg-[var(--background)] text-[var(--foreground)]">
      <main className="mx-auto grid w-full max-w-lg gap-3 px-4 py-10">
        <h1 className="text-2xl font-bold">Какая это деталь?</h1>
        <p className="leading-6 text-[var(--muted)]">
          Позиция {position} есть в нескольких файлах заказа. Сверьте название и
          размеры с этикеткой и выберите деталь.
        </p>
        <ul className="mt-2 grid gap-2">
          {choices.map((choice) => (
            <li key={choice.href}>
              <a
                href={choice.href}
                className="grid gap-0.5 rounded-2xl border border-[color:var(--line-strong)] bg-[var(--surface-strong)] px-4 py-3 transition hover:border-[var(--accent)]"
              >
                <span className="text-[12.5px] text-[var(--muted)]">
                  {choice.fileLabel}
                </span>
                <span className="font-semibold">{choice.name}</span>
                <span className="text-sm text-[var(--muted)] tabular-nums">
                  {choice.size}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="bg-[var(--surface-strong)] p-6">
      <h1 className="text-xl font-semibold text-[var(--foreground)]">
        {title}
      </h1>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{text}</p>
    </div>
  );
}

export function PartPageView({ found }: { found: PartPageResult }) {
  return (
    <div className="bg-[var(--surface)]">
      <section className="mx-auto max-w-[900px] px-4 py-6 sm:px-8 sm:py-10">
        {found === "expired" ? (
          <Notice
            title="Срок действия кода истёк"
            text="Код на этикетке работает месяц. Попросите менеджера выдать новый код проекта и напечатать этикетки заново."
          />
        ) : found === "no-bazis" ? (
          <Notice
            title="В заказе нет проекта Базиса"
            text="Сборка по QR показывает детали из файла Базиса (.b3d). В этой заявке такого файла нет, поэтому показать место детали нельзя. Обратитесь к менеджеру."
          />
        ) : found ? (
          <PartLocator project={found.project} panelIndex={found.panelIndex} />
        ) : (
          <Notice
            title="Деталь не найдена"
            text="Код на этикетке не читается, в названии проекта нет кода с сайта или проект уже удалён. Обратитесь к менеджеру."
          />
        )}
      </section>
    </div>
  );
}
