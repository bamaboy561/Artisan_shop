"use client";

import { useEffect, useState } from "react";

import { BazisFilePreview } from "@/components/bazis/bazis-file-preview";

// 3D-модель из SketchUp или PRO100, приложенная к заявке: скачиваем файл
// заявки и показываем тем же макетом, что проект Базиса (3D, сборка по
// шагам, список деталей). Модель читается в браузере.
export function RequestModelView({
  src,
  fileName,
}: {
  src: string;
  fileName: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch(src, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.blob();
      })
      .then((blob) => setFile(new File([blob], fileName)))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });

    return () => controller.abort();
  }, [src, fileName]);

  if (failed) {
    return (
      <p
        role="alert"
        className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
      >
        Не удалось открыть файл модели. Обновите страницу или скачайте файл.
      </p>
    );
  }

  if (!file) {
    return <p className="text-sm text-[var(--muted)]">Загружаем модель…</p>;
  }

  return <BazisFilePreview file={file} />;
}
