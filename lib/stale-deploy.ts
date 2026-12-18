"use client";

import { useEffect } from "react";

// После выкладки новой версии сайта открытая в браузере страница помнит
// старые кнопки и файлы. Нажатие такой кнопки (например «Создать
// сотрудника») падает с ошибкой «Server Action ... was not found on the
// server», а старый скрипт страницы — с ChunkLoadError. База при этом
// работает. Такую страницу достаточно один раз перезагрузить.
export function isStaleDeployError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  const text = `${typeof name === "string" ? name : ""} ${
    typeof message === "string" ? message : ""
  }`;
  return (
    /UnrecognizedActionError|ChunkLoadError/.test(text) ||
    /Server Action .* was not found on the server/i.test(text) ||
    /Failed to find Server Action/i.test(text) ||
    /Loading chunk [\w-]+ failed/i.test(text)
  );
}

const reloadKey = "artisan-stale-deploy-reload";
const reloadPauseMs = 30_000;

export function useStaleDeployReload(error: unknown) {
  const stale = isStaleDeployError(error);
  useEffect(() => {
    if (!stale) return;
    try {
      const last = Number(window.sessionStorage.getItem(reloadKey) ?? 0);
      // Не перезагружаем по кругу, если ошибка повторилась сразу.
      if (Date.now() - last < reloadPauseMs) return;
      window.sessionStorage.setItem(reloadKey, String(Date.now()));
    } catch {
      // sessionStorage недоступен — всё равно перезагружаем один раз.
    }
    window.location.reload();
  }, [stale]);
  return stale;
}
