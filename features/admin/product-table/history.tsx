"use client";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  History,
  Search,
  Undo2,
  RefreshCw,
} from "lucide-react";
import type { LogData, RequestLog, Undo } from "./history-store";
import "./table.css";
import "./history.css";
const date = (s: string) =>
  new Date(s).toLocaleString("ru-RU", {
    timeZone: "Asia/Bishkek",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const empty = { page: 0, batch: "", offset: 0, q: "" };
import { fieldRight, isGroup, type Rights } from "./rights";
export default function ProductHistory({
  rights,
  initial,
  load,
  undo,
  demo = false,
}: {
  rights: Rights;
  initial: LogData;
  load: (v: RequestLog) => Promise<LogData>;
  undo: (cmd: Undo) => Promise<{ error: string }>;
  demo?: boolean;
}) {
  const [data, set] = useState(initial),
    [params, change] = useState(empty),
    [query, search] = useState(""),
    [busy, wait] = useState(false),
    [message, tell] = useState(""),
    [choice, choose] = useState<Undo | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const g = data.entries.find((x) => x.batch === data.current);
  const single = data.details.find((d) => d.id === choice?.id);
  async function read(v: RequestLog) {
    wait(true);
    tell("");
    try {
      set(await load(v));
      change(v);
    } catch {
      tell("Не удалось загрузить журнал. Повторите запрос.");
    } finally {
      wait(false);
    }
  }
  function ask(id = "", count = 1) {
    if (!g) return;
    choose({ batch: g.batch, id, count });
    modal.current?.showModal();
  }
  async function apply() {
    if (!choice || busy) return;
    wait(true);
    try {
      const result = await undo(choice);
      modal.current?.close();
      await read({ ...params, batch: choice.batch });
      tell(
        result.error ||
          "Восстановлено полей · " +
            choice.count +
            ". Отмена записана в журнал.",
      );
    } catch {
      modal.current?.close();
      tell("Проверьте результат в журнале перед повторной попыткой.");
    } finally {
      wait(false);
    }
  }
  return (
    <main className="ptbl log-main">
      <header>
        <strong>
          artisan<i>.</i>
        </strong>{" "}
        / Товары / История {demo && <b>Локальная база</b>}
      </header>
      <div className="pt-title">
        <h1>История изменений</h1>
        <a href={demo ? "/admin/products" : "/admin/products/table"}>
          <ArrowLeft size={16} />К товарам
        </a>
      </div>
      <fieldset disabled={busy}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void read({ ...empty, q: query });
          }}
          className="log-filter"
        >
          <label>
            <Search size={17} />
            <input
              placeholder="Товар, артикул, сотрудник или источник"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <button className="pt-save">Найти</button>
          <button
            type="button"
            onClick={() => {
              search("");
              void read(empty);
            }}
          >
            <RefreshCw size={15} />
            Обновить
          </button>
          <small>Время Бишкека · UTC+6</small>
        </form>
        {message && <p role="status">{message}</p>}
        {!g ? (
          <p>
            {params.q
              ? "Поиск не дал результатов"
              : "Изменений пока нет. После первой записи здесь появятся автор и значения полей."}
          </p>
        ) : (
          <div className="log-split">
            <aside>
              <h3>
                <History size={18} />
                Операции
              </h3>
              {data.entries.map((e) => (
                <button
                  type="button"
                  key={e.batch}
                  className="log-item"
                  aria-pressed={e.batch === g.batch}
                  onClick={() => read({ ...params, batch: e.batch, offset: 0 })}
                >
                  <small>{date(e.at)}</small>
                  <strong>{e.origin}</strong>
                  <span>
                    {e.products === 1
                      ? e.sku + " · " + e.sample
                      : "Товаров " + e.products + " · полей " + e.total}
                  </span>
                  <small>
                    {e.who}
                    {!e.leftCount
                      ? " · отменено"
                      : e.leftCount < e.total
                        ? " · частично отменено"
                        : ""}
                  </small>
                </button>
              ))}
              {(params.page > 0 || data.more) && (
                <footer>
                  <button
                    disabled={!params.page}
                    onClick={() =>
                      read({
                        ...params,
                        batch: "",
                        offset: 0,
                        page: params.page - 1,
                      })
                    }
                  >
                    Назад
                  </button>
                  {params.page + 1}
                  <button
                    disabled={!data.more}
                    onClick={() =>
                      read({
                        ...params,
                        batch: "",
                        offset: 0,
                        page: params.page + 1,
                      })
                    }
                  >
                    Далее
                  </button>
                </footer>
              )}
            </aside>
            <section>
              <div className="log-summary">
                <div>
                  <h2>{g.origin}</h2>
                  <span>
                    {g.who} · {date(g.at)}
                  </span>
                </div>
                {!g.locked &&
                  rights.undo &&
                  (!isGroup(g.origin) || rights.bulk) &&
                  g.fields?.every((f) => rights[fieldRight(f)]) &&
                  g.leftCount > 0 && (
                    <button
                      className="pt-save"
                      onClick={() => ask("", g.leftCount)}
                    >
                      <Undo2 size={16} />
                      {g.leftCount === g.total
                        ? "Отменить операцию"
                        : "Отменить оставшиеся"}{" "}
                      · {g.leftCount}
                    </button>
                  )}
              </div>
              <div className="log-context">
                Товаров {g.products} · полей {g.total} · отменено{" "}
                {g.total - g.leftCount}
                {g.locked || !rights.undo ? " · только просмотр" : ""}
                {params.q && " · показана вся операция"}
              </div>
              <div className="log-row log-head">
                <span>Товар</span>
                <span>Поле</span>
                <span>Было</span>
                <span>Стало</span>
                <span />
              </div>
              {data.details.map((d) => (
                <div key={d.id} className="log-row">
                  <div>
                    <strong>{d.title}</strong>
                    <small>{d.sku}</small>
                  </div>
                  <div>{d.label}</div>
                  <div className="log-before">{d.prior}</div>
                  <div className="log-after">{d.result}</div>
                  {d.reversed ? (
                    <small>Отменено</small>
                  ) : g.locked ? (
                    <small>Запись</small>
                  ) : !rights.undo || !rights[fieldRight(d.field)] ? (
                    <small>Только просмотр</small>
                  ) : d.stale ? (
                    <small>Есть более поздняя правка</small>
                  ) : (
                    <button onClick={() => ask(d.id)}>
                      <Undo2 size={14} />
                      Отменить
                    </button>
                  )}
                </div>
              ))}
              {g.total > 50 && (
                <footer>
                  <button
                    disabled={!params.offset}
                    onClick={() =>
                      read({
                        ...params,
                        batch: g.batch,
                        offset: params.offset - 50,
                      })
                    }
                  >
                    Назад
                  </button>
                  {params.offset + 1}–{Math.min(g.total, params.offset + 50)} из{" "}
                  {g.total}
                  <button
                    disabled={params.offset + 50 >= g.total}
                    onClick={() =>
                      read({
                        ...params,
                        batch: g.batch,
                        offset: params.offset + 50,
                      })
                    }
                  >
                    Далее
                  </button>
                </footer>
              )}
            </section>
          </div>
        )}
      </fieldset>
      <dialog
        className="log-modal"
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>{single ? "Вернуть прежнее значение?" : "Отменить операцию?"}</h2>
        {single ? (
          <>
            <p>
              {single.sku} · {single.label}
            </p>
            <div>
              {single.result} <ArrowRight size={16} />{" "}
              <strong>{single.prior}</strong>
            </div>
          </>
        ) : (
          <p>
            {g?.origin} · {g?.who} · полей к восстановлению {choice?.count}
          </p>
        )}
        <p>
          Если эти поля изменили позже, отмена остановится. Остальные поля
          сохранятся.
        </p>
        <footer>
          <button disabled={busy} onClick={() => modal.current?.close()}>
            Закрыть
          </button>
          <button className="pt-save" disabled={busy} onClick={apply}>
            {busy ? "Восстанавливаем…" : "Подтвердить отмену"}
          </button>
        </footer>
      </dialog>
    </main>
  );
}
