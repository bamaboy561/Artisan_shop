"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useStaleDeployReload } from "@/lib/stale-deploy";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const stale = useStaleDeployReload(error);

  if (stale) {
    return (
      <div className="grid min-h-[60vh] place-items-center px-4 py-10">
        <div className="w-full max-w-[640px] rounded-[var(--radius-card)] border border-[color:var(--solid)]/10 bg-white p-6 text-center shadow-[0_24px_70px_rgba(21,20,17,0.08)] sm:p-10">
          <p className="text-xs font-semibold text-[var(--accent)]">
            Сайт обновляется
          </p>
          <h1 className="mx-auto mt-3 text-[1.75rem] leading-tight font-semibold tracking-[-0.04em] text-[var(--foreground)] sm:text-[2.25rem]">
            Подождите несколько секунд…
          </h1>
          <p className="mx-auto mt-4 max-w-[30rem] text-sm leading-7 text-[var(--muted)]">
            Выходит новая версия сайта. Данные в порядке. Страница откроется
            сама, после этого повторите действие ещё раз.
          </p>
          <div className="mt-8 flex justify-center">
            <Button
              type="button"
              variant="accent"
              onClick={() => window.location.reload()}
            >
              Обновить страницу
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-[60vh] place-items-center px-4 py-10">
      <div className="w-full max-w-[760px] rounded-[var(--radius-card)] border border-[color:var(--solid)]/10 bg-white p-6 text-center shadow-[0_24px_70px_rgba(21,20,17,0.08)] sm:p-10">
        <p className="text-xs font-semibold text-[var(--accent)]">
          Админка временно недоступна
        </p>
        <h1 className="mx-auto mt-3 max-w-[15ch] text-[2rem] leading-[0.96] font-semibold tracking-[-0.05em] text-[var(--foreground)] sm:text-[3rem]">
          Не удалось получить данные.
        </h1>
        <p className="mx-auto mt-4 max-w-[34rem] text-sm leading-7 text-[var(--muted)] sm:text-base">
          Данные не удалены. Нажмите «Повторить» или обновите страницу. Если
          ошибка повторяется, сообщите время и код ниже.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-xs text-[var(--muted)]">
            Код ошибки: {error.digest}
          </p>
        ) : null}
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button type="button" variant="accent" onClick={() => reset()}>
            Повторить
          </Button>
          <Link href="/">
            <Button type="button" variant="secondary">
              На сайт
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
