"use client";

import { createContext, useContext, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderOpen, Save } from "lucide-react";

import { saveConstructorProjectAction } from "@/app/(public)/konstruktor/actions";

import { inputClass } from "@/features/services/number-field";

import {
  CONSTRUCTOR_PROJECT_NAME_MAX,
  PENDING_PROJECT_KEY,
  type ConstructorProjectPayload,
} from "./project-data";
import { secondaryButton } from "./constructor-shell";

// Открытый проект «Мои проекты»: какой id обновлять при сохранении.
// Живёт в ConstructorTabs, чтобы не теряться между шагами.
export type ProjectState = {
  signedIn: boolean;
  // Блок «Предложение клиенту» (переключатель в админке).
  offersEnabled?: boolean;
  id: string | null;
  name: string;
  onSaved: (project: {
    id: string;
    name: string;
    payload: ConstructorProjectPayload;
  }) => void;
};

const ProjectContext = createContext<ProjectState | null>(null);
export const ProjectProvider = ProjectContext.Provider;
export const useProjectState = () => useContext(ProjectContext);

// Ключ проекта для ревизий заявок: сохранённый проект — его id, иначе
// ключ этой вкладки браузера (живёт, пока вкладка открыта). Та же мебель,
// отправленная в распил ещё раз, станет следующей ревизией заявки.
export function useProjectKey(
  product: string,
): (scope?: string) => string | undefined {
  const project = useContext(ProjectContext);
  return (scope) => {
    const base = project?.id || tabProjectKey(product);
    if (!base) return undefined;
    return (scope ? `${base}-${shortHash(scope)}` : base).slice(0, 64);
  };
}

// Ключ гостя из черновика: кухня, открытая в новой вкладке, заменит в
// калькуляторе свою прежнюю версию, а не добавится второй раз.
export function adoptTabProjectKey(product: string, key: string) {
  try {
    window.sessionStorage.setItem(`artisan-konstruktor-key-${product}`, key);
  } catch {
    // Браузер без хранилища: ключ останется своим у вкладки.
  }
}

// «Начать новую кухню»: новый ключ вкладки, иначе новая кухня в
// калькуляторе заменила бы прежнюю.
export function resetTabProjectKey(product: string) {
  try {
    window.sessionStorage.removeItem(`artisan-konstruktor-key-${product}`);
  } catch {
    // Браузер без хранилища: ключа и не было.
  }
}

export function tabProjectKey(product: string) {
  const storageKey = `artisan-konstruktor-key-${product}`;
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && /^[A-Za-z0-9_-]{6,40}$/.test(existing)) return existing;
    const created = `tab-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return undefined;
  }
}

// Короткая метка части проекта («блок Н3», «фасады») латиницей.
function shortHash(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return (hash >>> 0).toString(36);
}

// Проект, отложенный до входа в кабинет.
export type PendingProject = {
  name: string;
  summary: string;
  payload: ConstructorProjectPayload;
};

export function readPendingProject(): PendingProject | null {
  try {
    const raw = window.localStorage.getItem(PENDING_PROJECT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as PendingProject;
    return value?.payload ? value : null;
  } catch {
    return null;
  }
}

export function clearPendingProject() {
  try {
    window.localStorage.removeItem(PENDING_PROJECT_KEY);
  } catch {
    // Браузер без хранилища: нечего чистить.
  }
}

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  hour: "2-digit",
  minute: "2-digit",
});

// «Сохранить в мои проекты» на шаге «Итог»: имя проекта и одна кнопка.
// Без входа проект ждёт в браузере, а после входа сохраняется сам.
export function ProjectSaveBox({
  payload,
  summary,
  fallbackName,
}: {
  payload: ConstructorProjectPayload;
  summary: string;
  fallbackName: string;
}) {
  const project = useContext(ProjectContext);
  const [name, setName] = useState(project?.name || "");
  const [message, setMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  if (!project) return null;

  const projectName = name.trim() || fallbackName;

  const save = (asNew: boolean) => {
    setMessage(null);
    if (!project.signedIn) {
      try {
        window.localStorage.setItem(
          PENDING_PROJECT_KEY,
          JSON.stringify({ name: projectName, summary, payload }),
        );
      } catch {
        setMessage({
          tone: "error",
          text: "Браузер не дал сохранить проект. Войдите в кабинет и соберите заново.",
        });
        return;
      }
      router.push(`/login?next=${encodeURIComponent("/konstruktor?save=1")}`);
      return;
    }
    startTransition(async () => {
      const result = await saveConstructorProjectAction({
        id: asNew ? null : project.id,
        name: projectName,
        summary,
        payload,
      }).catch(() => null);
      if (!result) {
        setMessage({
          tone: "error",
          text: "Нет связи с сайтом. Проверьте интернет и нажмите ещё раз.",
        });
        return;
      }
      if (!result.ok) {
        setMessage({ tone: "error", text: result.message });
        return;
      }
      project.onSaved({ id: result.id, name: projectName, payload });
      setName(projectName);
      setMessage({
        tone: "ok",
        text: `Сохранено в ${dateFormatter.format(new Date())}.`,
      });
    });
  };

  return (
    <div className="grid gap-2 rounded-xl border border-[color:var(--line)] p-3">
      <p className="text-[13px] font-semibold">Мои проекты</p>
      <label className="grid gap-1 text-[12px] text-[var(--muted)]">
        Название проекта
        <input
          value={name}
          maxLength={CONSTRUCTOR_PROJECT_NAME_MAX}
          placeholder={fallbackName}
          onChange={(event) => setName(event.target.value)}
          className={inputClass}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => save(false)}
          className={secondaryButton}
        >
          <Save className="size-4" />
          {pending
            ? "Сохраняем…"
            : project.id
              ? "Сохранить изменения"
              : "Сохранить в мои проекты"}
        </button>
        {project.id ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => save(true)}
            className={secondaryButton}
          >
            Сохранить как новый
          </button>
        ) : null}
      </div>
      {message ? (
        <p
          role="status"
          className={
            message.tone === "ok"
              ? "text-[12px] text-emerald-700"
              : "text-[12px] text-red-700"
          }
        >
          {message.text}{" "}
          {message.tone === "ok" ? (
            <Link
              href="/account/projects"
              className="inline-flex items-center gap-1 underline"
            >
              <FolderOpen className="size-3.5" />
              Открыть мои проекты
            </Link>
          ) : null}
        </p>
      ) : (
        <p className="text-[12px] leading-5 text-[var(--muted)]">
          {project.signedIn
            ? "Проект останется в личном кабинете: откроете, поправите, скопируете или отправите в распил позже."
            : "Нужен вход в личный кабинет. Проект подождёт и сохранится сразу после входа."}
        </p>
      )}
    </div>
  );
}
