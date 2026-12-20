"use client";

import Link from "next/link";
import { CircleCheck, MessageCircle, RotateCcw, Pencil } from "lucide-react";

import { companyContacts } from "@/lib/site-config";

// Экран после отправки заявки на распил: номер, что будет дальше, связь.
// Раньше была бледная строка под кнопкой, форма оставалась заполненной,
// и клиенты не понимали, ушла ли заявка, — жали «Отправить» ещё раз.
export function CutRequestSent({
  number,
  phone,
  inAccount,
  onEdit,
  onNew,
}: {
  number: string | null;
  phone: string;
  inAccount: boolean;
  onEdit: () => void;
  onNew: () => void;
}) {
  const title = number ? `Заявка ${number} принята` : "Заявка принята";
  const whatsappText = number
    ? `Здравствуйте! Заявка на распил ${number} с сайта.`
    : "Здравствуйте! Заявка на распил с сайта.";
  const whatsappHref = `${companyContacts.whatsapp}?text=${encodeURIComponent(whatsappText)}`;

  return (
    <div role="status" aria-live="polite" className="grid gap-4">
      <div className="flex items-start gap-3">
        <CircleCheck
          aria-hidden="true"
          className="mt-0.5 size-8 shrink-0 text-[#1f7a4d]"
        />
        <div className="min-w-0">
          <p className="text-[1.25rem] leading-tight font-semibold text-[var(--foreground)] sm:text-[1.45rem]">
            {title}
          </p>
          <p className="mt-1.5 text-[13px] leading-5 text-[var(--muted)] sm:text-sm">
            Отправлять ещё раз не нужно. Менеджер проверит раскрой и позвонит
            {phone ? (
              <>
                {" "}
                на <span className="text-[var(--foreground)]">{phone}</span>
              </>
            ) : null}
            , чтобы подтвердить сумму и срок.
          </p>
        </div>
      </div>

      <ol className="grid gap-2 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-3 text-[13px] leading-5 text-[var(--foreground)] sm:grid-cols-3 sm:gap-3 sm:text-sm">
        <li className="flex gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#1f7a4d] text-[11px] font-semibold text-white">
            ✓
          </span>
          Заявка с картой раскроя у менеджера
        </li>
        <li className="flex gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded-full border border-[color:var(--line-strong)] text-[11px] font-semibold">
            2
          </span>
          Звонок: сумма, срок, кромка
        </li>
        <li className="flex gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded-full border border-[color:var(--line-strong)] text-[11px] font-semibold">
            3
          </span>
          Распил и выдача готовых деталей
        </li>
      </ol>

      <p className="text-[12px] leading-5 text-[var(--muted)]">
        Работаем {companyContacts.hours}. Номер заявки назовите менеджеру, если
        будете звонить сами: {companyContacts.phone}.
      </p>

      <div className="grid gap-2 sm:flex sm:flex-wrap">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)]"
        >
          <MessageCircle aria-hidden="true" className="size-4" />
          Написать в WhatsApp
        </a>
        {inAccount ? (
          <Link
            href="/account/requests"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[color:var(--line-strong)] px-5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-strong)]"
          >
            Статус в «Мои заявки»
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-[color:var(--line)] pt-3 text-[13px]">
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1.5 text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
        >
          <Pencil aria-hidden="true" className="size-3.5" />
          Исправить и отправить заново
        </button>
        <button
          type="button"
          onClick={onNew}
          className="inline-flex items-center gap-1.5 text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
        >
          <RotateCcw aria-hidden="true" className="size-3.5" />
          Новый раскрой
        </button>
      </div>
    </div>
  );
}
