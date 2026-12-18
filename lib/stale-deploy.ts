"use client";

import { useEffect, useState } from "react";

// Ошибки, которые бывают только во время выкладки новой версии сайта.
//
// 1. Открытая в браузере страница помнит старые кнопки и файлы. Нажатие
//    такой кнопки (например «Создать сотрудника») падает с ошибкой
//    «Server Action ... was not found on the server», а старый скрипт
//    страницы — с ChunkLoadError.
// 2. Пока сервер перезапускается (несколько секунд), запросы получают
//    ответ 502 от веб-сервера или обрываются. Next пишет тогда
//    «An unexpected response was received from the server» или
//    «Failed to fetch».
//
// В обоих случаях данные в порядке: нужно дождаться, пока сайт снова
// ответит, и один раз перезагрузить страницу.
function errorText(error: unknown) {
  if (!error || typeof error !== "object") return "";
  const { name, message } = error as { name?: unknown; message?: unknown };
  return `${typeof name === "string" ? name : ""} ${
    typeof message === "string" ? message : ""
  }`;
}

export function isStaleDeployError(error: unknown) {
  const text = errorText(error);
  return (
    /UnrecognizedActionError|ChunkLoadError/.test(text) ||
    /Server Action .* was not found on the server/i.test(text) ||
    /Failed to find Server Action/i.test(text) ||
    /Loading (CSS )?chunk [\w-]+ failed/i.test(text)
  );
}

export function isServerRestartError(error: unknown) {
  const text = errorText(error);
  return (
    /An unexpected response was received from the server/i.test(text) ||
    /Failed to fetch|NetworkError when attempting to fetch|Load failed/i.test(
      text,
    ) ||
    /Connection closed/i.test(text)
  );
}

export function isDeployError(error: unknown) {
  return isStaleDeployError(error) || isServerRestartError(error);
}

const reloadKey = "artisan-stale-deploy-reload";
const reloadPauseMs = 30_000;
const waitStepMs = 2_000;
const waitLimitMs = 90_000;

function readLastReload() {
  try {
    return Number(window.sessionStorage.getItem(reloadKey) ?? 0);
  } catch {
    return 0;
  }
}

async function siteAnswers() {
  try {
    const response = await fetch(window.location.href, {
      method: "HEAD",
      cache: "no-store",
      credentials: "same-origin",
      // Зависший запрос не должен держать страницу дольше общего лимита.
      signal: AbortSignal.timeout(5_000),
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

// Возвращает true, пока страница ждёт сайт и перезагружается сама. Если
// ошибка повторилась сразу после такой перезагрузки, возвращает false:
// тогда страница ошибки показывает обычные кнопки, а не вечное ожидание.
export function useStaleDeployReload(error: unknown) {
  const deploy = isDeployError(error);
  const [willReload] = useState(
    () =>
      deploy &&
      typeof window !== "undefined" &&
      Date.now() - readLastReload() >= reloadPauseMs,
  );
  useEffect(() => {
    if (!willReload) return;
    let cancelled = false;
    const startedAt = Date.now();
    const reload = () => {
      try {
        window.sessionStorage.setItem(reloadKey, String(Date.now()));
      } catch {
        // sessionStorage недоступен — всё равно перезагружаем один раз.
      }
      window.location.reload();
    };
    const check = async () => {
      if (cancelled) return;
      if ((await siteAnswers()) || Date.now() - startedAt > waitLimitMs) {
        if (!cancelled) reload();
        return;
      }
      window.setTimeout(check, waitStepMs);
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, [willReload]);
  return willReload;
}
