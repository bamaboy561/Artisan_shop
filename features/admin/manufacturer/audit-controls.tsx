"use client";
import { useRef, useState } from "react";
import { History, Undo2, Database } from "lucide-react";
import type { Commit, Command, HistoryEntry, Row } from "./batch-types";
export default function AuditControls({
  commit,
  history,
  selected,
  field,
  local,
  show,
}: {
  commit: Commit;
  history: HistoryEntry[];
  selected: Row[];
  field: string;
  local: boolean;
  show: (skus: string[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [undo, setUndo] = useState<HistoryEntry | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const changes = selected.flatMap((r) =>
    r.changes.filter((c) => !field || c.type === field),
  );
  function ask(entry: HistoryEntry | null) {
    setUndo(entry);
    fail("");
    dialog.current?.showModal();
  }
  async function run() {
    const cmd: Command = undo
      ? { undo: undo.key }
      : { items: selected.map((r) => ({ id: r.id!, stamp: r.stamp! })), field };
    wait(true);
    try {
      const result = await commit(cmd);
      if (result.error) fail(result.error);
      else {
        window.location.reload();
        return;
      }
    } catch {
      fail("Связь прервалась. Проверьте историю перед повторной записью.");
    }
    wait(false);
  }
  return (
    <div className="audit-controls">
      <div className="audit-actions">
        <details open={history.length > 0}>
          <summary>
            <History size={18} /> История изменений · {history.length}
          </summary>
          {history.length === 0 && <p>Здесь появятся последние 15 операций.</p>}
          {history.map((h) => (
            <div key={h.key} className="audit-entry">
              <span>
                {new Date(h.at).toISOString().slice(0, 16).replace("T", " ")}{" "}
                UTC
              </span>
              <button onClick={() => show(h.skus)}>
                Товаров {h.count} · полей {h.fields}
              </button>
              {h.undone ? (
                <span>Отменено</span>
              ) : (
                <button onClick={() => ask(h)}>
                  <Undo2 size={16} />
                  Отменить
                </button>
              )}
            </div>
          ))}
        </details>
        <button
          className="mass-go"
          disabled={!selected.length}
          onClick={() => ask(null)}
        >
          <Database size={16} />
          {local ? "Записать в локальную базу" : "Записать в каталог"} ·{" "}
          {selected.length}
        </button>
      </div>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>{undo ? "Отменить операцию?" : "Проверка перед записью"}</h2>
        <p>
          {local ? "Локальная база Artisan" : "Каталог магазина"} · товаров{" "}
          {undo?.count ?? selected.length} · полей{" "}
          {undo?.fields ?? changes.length}
        </p>
        {!undo && (
          <ul>
            {[
              ["photo", "Фотографии"],
              ["brand", "Бренды"],
              ["spec", "Характеристики"],
            ].map(([type, label]) => (
              <li key={type}>
                {label}{" "}
                <strong>{changes.filter((c) => c.type === type).length}</strong>
              </li>
            ))}
          </ul>
        )}
        <p>
          {undo
            ? "Удалятся только добавленные этой операцией данные. Если карточки менялись позже, отмена будет заблокирована."
            : "Цены и остатки сохранятся. При конфликте запись всей группы остановится."}
        </p>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button disabled={busy} onClick={() => dialog.current?.close()}>
            Закрыть
          </button>
          <button className="mass-go" disabled={busy || !!error} onClick={run}>
            {busy
              ? "Сохраняем…"
              : undo
                ? "Подтвердить отмену"
                : "Подтвердить запись"}
          </button>
        </footer>
      </dialog>
    </div>
  );
}
