import Link from "next/link";

import type { RequestRevisionInfo } from "@/lib/server/request-snapshots";

const numberOf = (item: { id: string; number: string | null }) =>
  item.number ?? item.id.slice(0, 8);

// Ревизия заявки: тот же проект конструктора, отправленный ещё раз.
// Красная полоса — у заявки есть более новая ревизия, резать её не надо,
// пока не уточнили у клиента.
export function RequestRevisionPanel({ info }: { info: RequestRevisionInfo }) {
  if (!info.next && !info.previous && info.revision <= 1) return null;
  return (
    <section
      className={
        info.next
          ? "rounded-[var(--radius-card)] border-2 border-[#d92d20] bg-[#fef3f2] p-5"
          : "rounded-[var(--radius-card)] border border-[color:var(--line-strong)] bg-white/82 p-5"
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">
          Ревизия {info.revision}
          {info.label ? ` · ${info.label}` : ""}
        </h2>
        <span className="text-sm text-[var(--muted-foreground)]">
          Деталей в снимке: {info.partCount}
        </span>
      </div>
      {info.next ? (
        <p className="mt-2 text-sm font-semibold text-[#b42318]">
          Клиент прислал новую ревизию этого проекта —{" "}
          <Link
            href={`/admin/requests/${info.next.id}`}
            className="underline underline-offset-2"
          >
            заявка {numberOf(info.next)}
          </Link>
          . Уточните у клиента, какую резать.
        </p>
      ) : null}
      {info.previous ? (
        <>
          <p className="mt-2 text-sm text-[var(--foreground)]">
            Прошлая ревизия —{" "}
            <Link
              href={`/admin/requests/${info.previous.id}`}
              className="font-semibold underline underline-offset-2"
            >
              заявка {numberOf(info.previous)}
            </Link>
            . Что изменилось:
          </p>
          <ul className="mt-2 space-y-1 text-sm leading-6 text-[var(--foreground)]">
            {info.diffLines.slice(0, 60).map((line, index) => (
              <li key={index}>• {line}</li>
            ))}
            {info.diffLines.length > 60 ? (
              <li>…и ещё {info.diffLines.length - 60}</li>
            ) : null}
          </ul>
        </>
      ) : null}
    </section>
  );
}
