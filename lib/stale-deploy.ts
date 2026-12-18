"use client";

import { useEffect, useState } from "react";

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

function readLastReload() {
  try {
    return Number(window.sessionStorage.getItem(reloadKey) ?? 0);
  } catch {
    return 0;
  }
}

// Возвращает true, пока страница перезагружается сама. Если ошибка
// повторилась сразу после такой перезагрузки, возвращает false: тогда
// страница ошибки показывает обычные кнопки, а не вечное «Обновляем…».
export function useStaleDeployReload(error: unknown) {
  const stale = isStaleDeployError(error);
  const [willReload] = useState(
    () =>
      stale &&
      typeof window !== "undefined" &&
      Date.now() - readLastReload() >= reloadPauseMs,
  );
  useEffect(() => {
    if (!willReload) return;
    try {
      window.sessionStorage.setItem(reloadKey, String(Date.now()));
    } catch {
      // sessionStorage недоступен — всё равно перезагружаем один раз.
    }
    window.location.reload();
  }, [willReload]);
  return willReload;
}
