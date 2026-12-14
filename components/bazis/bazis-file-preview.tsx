"use client";

import type { Object3D } from "three";
import { useEffect, useState } from "react";

import { AssemblyView } from "@/features/bazis/assembly/assembly-view";
import { isModelFile, modelReadError } from "@/features/bazis/model-file";
import type {
  BazisViewProject,
  BazisViewResponse,
} from "@/features/bazis/project-view";
import { companyContacts } from "@/lib/site-config";

// Проект Базиса сразу после выбора файла: в калькуляторе распила и в форме
// приёма заказа. Тот же вид, что на странице сборки по QR: 3D, сборка по
// шагам с крепежом, фото как в рендере. Файл только читается, копия на
// сайте здесь не сохраняется.
export function BazisFilePreview({
  file,
  tone = "walnut",
  bare = false,
}: {
  file: File | null;
  // studio — светлый вид витрины (калькулятор распила).
  tone?: "walnut" | "studio";
  // Без своей рамки и заголовка: их рисует карточка проекта вокруг.
  bare?: boolean;
}) {
  const [original, setOriginal] = useState<Object3D>();
  const [project, setProject] = useState<BazisViewProject | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) {
      return;
    }

    const controller = new AbortController();
    const body = new FormData();

    body.set("file", file);
    // Состояние зависит от файла, который пришёл снаружи.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState("loading");
    setProject(null);
    setOriginal(undefined);

    // Модель из SketchUp/Pro100 читаем прямо в браузере, проект Базиса —
    // на сервере.
    const load: Promise<BazisViewResponse> = isModelFile(file)
      ? import("@/features/bazis/model-import")
          .then(async ({ readModelProject, originalOf }) => {
            const project = await readModelProject(file);
            if (!controller.signal.aborted) setOriginal(originalOf(project));
            return project;
          })
          .then(
            (project) => ({ ok: true, project }) as const,
            (reason: unknown) => ({
              ok: false,
              error: modelReadError(file.name, reason),
            }),
          )
      : fetch("/api/bazis/project?keep=0", {
          method: "POST",
          body,
          signal: controller.signal,
        }).then((response) => response.json() as Promise<BazisViewResponse>);

    load
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) {
          setProject(result.project);
          setState("idle");
        } else {
          setError(result.error);
          setState("error");
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;

        setError("Не получилось показать макет: проверьте интернет.");
        setState("error");
      });

    return () => controller.abort();
  }, [file]);

  if (!file) {
    return null;
  }

  const body = (
    <>
      {state === "loading" ? (
        <div
          aria-live="polite"
          className={
            tone === "studio"
              ? "grid h-[46svh] min-h-72 place-items-center rounded-2xl bg-[radial-gradient(120%_90%_at_50%_15%,#faf7f2_0%,#eee8de_55%,#e3dbcd_100%)] lg:h-[56vh]"
              : "grid h-60 place-items-center rounded-2xl bg-[#1b1713] text-[#b3a89b]"
          }
        >
          <span className="grid justify-items-center gap-3 text-sm text-[var(--muted)]">
            <span
              aria-hidden
              className="size-9 animate-spin rounded-full border-[3px] border-[color:var(--line)] border-t-[var(--accent)]"
            />
            Строим 3D-макет…
          </span>
        </div>
      ) : null}
      {state === "error" ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}
      {project ? (
        <AssemblyView
          // Новый файл — новый просмотр с чистыми отметками.
          key={`${file.name}:${file.size}:${file.lastModified}`}
          project={project}
          original={original}
          initialPanel={null}
          storageKey={`file:${file.name}:${file.size}`}
          whatsapp={companyContacts.whatsapp}
          embedded
          tone={tone}
        />
      ) : null}
    </>
  );

  if (bare) {
    return <div className="grid gap-2">{body}</div>;
  }

  return (
    <div className="grid gap-2 border border-[color:var(--line)] bg-[var(--surface-strong)] p-3">
      <p className="text-sm font-semibold text-[var(--foreground)]">
        Макет проекта{project?.orderName ? ` «${project.orderName}»` : ""}
        <span className="ml-2 font-normal text-[var(--muted)]">
          {file.name}
        </span>
      </p>
      {body}
    </div>
  );
}
