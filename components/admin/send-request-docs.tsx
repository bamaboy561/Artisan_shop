"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { Copy, MessageCircle, Send, Share2 } from "lucide-react";

import {
  getRequestDocsLinkAction,
  sendRequestDocsTelegramAction,
} from "@/app/admin/requests/[id]/send-docs-actions";
import { buildWhatsappHref } from "@/features/admin/whatsapp";
import { MAX_REQUEST_DOC_FILES } from "@/features/cutting/request-docs";
import { companyContacts } from "@/lib/site-config";

type DocFile = {
  id: string;
  fileName: string;
  fileUrl: string;
  isInternal: boolean;
  defaultChecked: boolean;
};

type SendRequestDocsProps = {
  requestId: string;
  number: string;
  contactName: string;
  contactPhone: string;
  files: DocFile[];
  initialUrl: string | null;
  telegramLinked: boolean;
};

function messageText(name: string, number: string, url: string) {
  const firstName = name.trim().split(/\s+/)[0] || "";

  return [
    `Здравствуйте${firstName ? `, ${firstName}` : ""}!`,
    `Документы по вашей заявке на распил ${number}: маршрутный лист и отчёт GibLab.`,
    `Открыть и скачать: ${url}`,
    `Artisan, ${companyContacts.phone}`,
  ].join("\n");
}

function noopSubscribe() {
  return () => {};
}

function canShareFiles() {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;

  try {
    return navigator.canShare({
      files: [new File(["x"], "test.pdf", { type: "application/pdf" })],
    });
  } catch {
    return false;
  }
}

// «Отправить клиенту»: маршрутный лист (PDF) и файлы результата (отчёт
// GibLab) в WhatsApp ссылкой, файлами через «Поделиться» телефона или
// компьютера, или прямо в Telegram-бот клиента.
export function SendRequestDocs({
  requestId,
  number,
  contactName,
  contactPhone,
  files,
  initialUrl,
  telegramLinked,
}: SendRequestDocsProps) {
  const [withRouteSheet, setWithRouteSheet] = useState(true);
  const [fileIds, setFileIds] = useState(
    files
      .filter((file) => file.defaultChecked)
      .map((file) => file.id)
      .slice(0, MAX_REQUEST_DOC_FILES),
  );
  const [url, setUrl] = useState(initialUrl);
  const [linkPending, startLink] = useTransition();
  const [telegramPending, startTelegram] = useTransition();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const shareSupported = useSyncExternalStore(
    noopSubscribe,
    canShareFiles,
    () => false,
  );
  const [sharing, setSharing] = useState(false);
  const prepared = useRef<{ key: string; files: File[] } | null>(null);
  // Ответ на старый выбор галочек не должен вернуть старую ссылку.
  const linkRequest = useRef(0);
  const nothingSelected = !withRouteSheet && fileIds.length === 0;

  // Новая ссылка под выбранные файлы.
  function select(nextRouteSheet: boolean, nextIds: string[]) {
    const requestNo = ++linkRequest.current;
    setWithRouteSheet(nextRouteSheet);
    setFileIds(nextIds);
    setUrl(null);

    if (!nextRouteSheet && nextIds.length === 0) {
      return;
    }

    startLink(async () => {
      const result = await getRequestDocsLinkAction({
        requestId,
        fileIds: nextIds,
        withRouteSheet: nextRouteSheet,
      });
      if (requestNo === linkRequest.current) {
        setUrl(result.url);
      }
    });
  }

  const selectionKey = `${url}|${fileIds.join(",")}|${withRouteSheet}`;

  async function loadFiles() {
    if (!url) return [];
    const list: File[] = [];

    if (withRouteSheet) {
      // Берём из ссылки только токен и качаем PDF со своего сайта.
      const token = new URL(url).pathname.match(
        /^\/dokumenty\/([\w.-]+)$/,
      )?.[1];
      if (!token) throw new Error("route-sheet");
      const response = await fetch(
        `/dokumenty/${encodeURIComponent(token)}/marshrutnyj-list`,
      );
      if (!response.ok) throw new Error("route-sheet");
      list.push(
        new File([await response.blob()], `Маршрутный лист ${number}.pdf`, {
          type: "application/pdf",
        }),
      );
    }

    for (const id of fileIds) {
      const file = files.find((item) => item.id === id);
      if (!file) continue;
      const response = await fetch(file.fileUrl);
      if (!response.ok) throw new Error(file.fileName);
      const blob = await response.blob();
      list.push(
        new File([blob], file.fileName, {
          type: blob.type || "application/octet-stream",
        }),
      );
    }

    return list;
  }

  // Файлы скачиваем заранее: «Поделиться» должно открыться сразу по
  // нажатию, иначе телефон его не покажет.
  useEffect(() => {
    if (!shareSupported || !url || linkPending) return;
    let cancelled = false;
    const key = selectionKey;

    loadFiles()
      .then((list) => {
        if (!cancelled) prepared.current = { key, files: list };
      })
      .catch(() => {
        if (!cancelled) prepared.current = null;
      });

    return () => {
      cancelled = true;
    };
    // loadFiles читает те же значения, что и selectionKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareSupported, selectionKey, linkPending]);

  async function shareFiles() {
    if (!url) return;
    setNotice(null);
    setSharing(true);

    try {
      const list =
        prepared.current?.key === selectionKey
          ? prepared.current.files
          : await loadFiles();

      if (!navigator.canShare?.({ files: list })) {
        setNotice({
          ok: false,
          text: "Это устройство не может отправить такие файлы. Отправьте ссылкой в WhatsApp.",
        });
        return;
      }

      await navigator.share({
        files: list,
        text: `Документы по заявке ${number}. Artisan, ${companyContacts.phone}`,
      });
    } catch (error) {
      if ((error as Error)?.name !== "AbortError") {
        setNotice({
          ok: false,
          text: "Не получилось открыть «Поделиться». Отправьте ссылкой в WhatsApp.",
        });
      }
    } finally {
      setSharing(false);
    }
  }

  function sendTelegram() {
    setNotice(null);
    startTelegram(async () => {
      const result = await sendRequestDocsTelegramAction({
        requestId,
        fileIds,
        withRouteSheet,
      });
      setNotice({ ok: result.ok, text: result.message });
    });
  }

  async function copyLink() {
    if (!url) return;

    try {
      await navigator.clipboard.writeText(
        messageText(contactName, number, url),
      );
      setNotice({ ok: true, text: "Сообщение со ссылкой скопировано." });
    } catch {
      setNotice({ ok: false, text: url });
    }
  }

  const text = url ? messageText(contactName, number, url) : "";
  const whatsappHref = url
    ? (buildWhatsappHref(contactPhone, text) ??
      `https://wa.me/?text=${encodeURIComponent(text)}`)
    : null;
  const disabled = !url || linkPending;
  const button =
    "inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-50";

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <label className="flex items-center gap-2 text-sm text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={withRouteSheet}
            onChange={(event) => select(event.target.checked, fileIds)}
            className="size-4 accent-[var(--accent)]"
          />
          Маршрутный лист {number} (PDF)
        </label>
        {files.map((file) => (
          <label
            key={file.id}
            className="flex items-center gap-2 text-sm break-all text-[var(--foreground)]"
          >
            <input
              type="checkbox"
              checked={fileIds.includes(file.id)}
              disabled={
                !fileIds.includes(file.id) &&
                fileIds.length >= MAX_REQUEST_DOC_FILES
              }
              onChange={(event) =>
                select(
                  withRouteSheet,
                  event.target.checked
                    ? [...fileIds, file.id]
                    : fileIds.filter((id) => id !== file.id),
                )
              }
              className="size-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              {file.fileName}
              {file.isInternal ? (
                <span className="ml-2 text-xs text-[var(--muted)]">
                  (внутренний)
                </span>
              ) : null}
            </span>
          </label>
        ))}
        {fileIds.length >= MAX_REQUEST_DOC_FILES ? (
          <p className="text-xs text-[var(--muted)]">
            За раз можно отправить {MAX_REQUEST_DOC_FILES} файлов.
          </p>
        ) : null}
        {files.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">
            Отчёт GibLab ещё не прикреплён. Добавьте его выше в «Файлы
            результата», и он появится здесь.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <a
          href={disabled ? undefined : (whatsappHref ?? undefined)}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={disabled}
          className={`${button} bg-emerald-600 text-white hover:bg-emerald-700 ${disabled ? "pointer-events-none opacity-50" : ""}`}
        >
          <MessageCircle className="size-4" />
          WhatsApp: ссылка на файлы
        </a>
        {shareSupported ? (
          <button
            type="button"
            onClick={shareFiles}
            disabled={disabled || sharing}
            className={`${button} border border-[color:var(--line-strong)] text-[var(--foreground)] hover:border-[color:var(--foreground)]`}
          >
            <Share2 className="size-4" />
            {sharing ? "Готовим файлы..." : "Отправить файлами"}
          </button>
        ) : null}
        {telegramLinked ? (
          <button
            type="button"
            onClick={sendTelegram}
            disabled={nothingSelected || telegramPending}
            className={`${button} bg-sky-600 text-white hover:bg-sky-700`}
          >
            <Send className="size-4" />
            {telegramPending ? "Отправляем..." : "В Telegram-бот клиенту"}
          </button>
        ) : null}
        <button
          type="button"
          onClick={copyLink}
          disabled={disabled}
          className={`${button} border border-[color:var(--line-strong)] text-[var(--foreground)] hover:border-[color:var(--foreground)]`}
        >
          <Copy className="size-4" />
          Копировать
        </button>
      </div>

      {notice ? (
        <p
          role="status"
          className={`text-sm break-all ${notice.ok ? "text-emerald-700" : "text-red-700"}`}
        >
          {notice.text}
        </p>
      ) : null}

      <p className="text-xs leading-5 text-[var(--muted)]">
        «WhatsApp: ссылка на файлы» сразу открывает чат с клиентом: он получает
        ссылку и скачивает PDF одним нажатием. «Отправить файлами» шлёт сами
        файлы: выберите WhatsApp и чат клиента в окне «Поделиться».
        {telegramLinked
          ? " Telegram-бот присылает файлы клиенту сам."
          : " Если клиент подключит Telegram-бот, файлы можно будет отправить ему одной кнопкой."}
      </p>
    </div>
  );
}
