import type { Metadata } from "next";
import { Download, FileText, MessageCircle, Phone } from "lucide-react";

import { companyContacts } from "@/lib/site-config";
import { readRequestDocsToken } from "@/lib/server/request-docs-token";
import {
  getRequestDocs,
  requestDocsRouteSheetPath,
} from "@/lib/server/request-docs";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Документы по заявке — Artisan",
  robots: { index: false, follow: false },
};

type DocsPageProps = {
  params: Promise<{ token: string }>;
};

function fileHref(file: { fileName: string; fileUrl: string }) {
  const viewable = /\.(pdf|jpe?g|png|webp)$/i.test(file.fileName);

  return !viewable && /^https:\/\//.test(file.fileUrl)
    ? `${file.fileUrl}${file.fileUrl.includes("?") ? "&" : "?"}download=1`
    : file.fileUrl;
}

function sizeText(size: number | null) {
  return size ? `${Math.max(size / 1024 / 1024, 0.01).toFixed(2)} МБ` : "";
}

// Страница по ссылке из WhatsApp/Telegram: клиент открывает и скачивает
// маршрутный лист и отчёт GibLab по своей заявке распила.
export default async function RequestDocsPage({ params }: DocsPageProps) {
  const { token } = await params;
  const decoded = decodeURIComponent(token);
  const payload = readRequestDocsToken(decoded);
  const docs = payload ? await getRequestDocs(payload) : null;

  return (
    <div className="bg-[var(--surface)]">
      <section className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
        {docs ? (
          <>
            <p className="text-sm font-semibold text-[var(--accent)]">
              Artisan · распил
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[var(--foreground)]">
              Документы по заявке {docs.number}
            </h1>
            <p className="mt-3 text-[var(--muted)]">
              {docs.contactName}, здесь файлы по вашему заказу. Нажмите, чтобы
              открыть или скачать.
            </p>

            <ul className="mt-8 grid gap-3">
              {docs.withRouteSheet ? (
                <li>
                  <a
                    href={requestDocsRouteSheetPath(
                      encodeURIComponent(decoded),
                    )}
                    target="_blank"
                    rel="noopener"
                    className="flex items-center gap-4 rounded-[var(--radius-card)] border border-[color:var(--line-strong)] bg-white p-4 transition hover:border-[color:var(--foreground)]"
                  >
                    <FileText className="size-8 shrink-0 text-[var(--accent)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-[var(--foreground)]">
                        Маршрутный лист {docs.number}
                      </span>
                      <span className="text-sm text-[var(--muted)]">
                        PDF · детали, материалы, стоимость работ
                      </span>
                    </span>
                    <Download className="size-5 shrink-0 text-[var(--muted)]" />
                  </a>
                </li>
              ) : null}
              {docs.files.map((file) => (
                <li key={file.id}>
                  <a
                    href={fileHref(file)}
                    target="_blank"
                    rel="noopener"
                    className="flex items-center gap-4 rounded-[var(--radius-card)] border border-[color:var(--line-strong)] bg-white p-4 transition hover:border-[color:var(--foreground)]"
                  >
                    <FileText className="size-8 shrink-0 text-[var(--accent)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold break-words text-[var(--foreground)]">
                        {file.fileName}
                      </span>
                      <span className="text-sm text-[var(--muted)]">
                        {sizeText(file.size)}
                      </span>
                    </span>
                    <Download className="size-5 shrink-0 text-[var(--muted)]" />
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-[var(--foreground)]">
              Ссылка устарела
            </h1>
            <p className="mt-3 text-[var(--muted)]">
              Ссылка на документы действует 60 дней. Напишите нам, и менеджер
              пришлёт файлы ещё раз.
            </p>
          </>
        )}

        <div className="mt-10 flex flex-wrap gap-3 border-t border-[color:var(--line)] pt-6 text-sm">
          <a
            href={companyContacts.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 font-semibold text-emerald-700"
          >
            <MessageCircle className="size-4" />
            WhatsApp
          </a>
          <a
            href={`tel:${companyContacts.phoneTel}`}
            className="inline-flex items-center gap-2 font-semibold text-[var(--foreground)]"
          >
            <Phone className="size-4" />
            {companyContacts.phone}
          </a>
          <span className="text-[var(--muted)]">
            {companyContacts.address}, {companyContacts.hours}
          </span>
        </div>
      </section>
    </div>
  );
}
