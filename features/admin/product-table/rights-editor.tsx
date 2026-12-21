"use client";
import { useState } from "react";
import {
  ArrowLeft,
  Check,
  LockKeyhole,
  Search,
  ShieldCheck,
  Tags,
  Package,
  Layers,
  Undo2,
  ClipboardList,
} from "lucide-react";
import { none, full, keys, labels, type Employee, type Grant } from "./rights";
import "./rights.css";
const icons = {
  price: Tags,
  stock: Package,
  edit: ClipboardList,
  bulk: Layers,
  undo: Undo2,
};
const notes = {
  price: "Изменять цену продажи и старую цену",
  stock: "Менять количество и статус наличия",
  edit: "Менять описание, бренд, категорию, фото и характеристики",
  bulk: "Применять разрешённые правки к группе товаров",
  undo: "Возвращать прежние значения доступных полей из истории",
};
const role = (r: string) =>
  r === "SUPER_ADMIN"
    ? "Супер-администратор"
    : r === "ADMIN"
      ? "Администратор"
      : "Менеджер";
export default function Editor({
  initial,
  save,
  demo = false,
}: {
  initial: Employee[];
  save: (cmd: Grant) => Promise<{ error: string; version?: string }>;
  demo?: boolean;
}) {
  const [list, setList] = useState(initial),
    [id, select] = useState(
      (initial.find((x) => x.role === "MANAGER") || initial[0]).id,
    ),
    [q, search] = useState(""),
    [draft, set] = useState(list.find((x) => x.id === id)!.rights),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const current = list.find((x) => x.id === id)!,
    fixed = current.role === "SUPER_ADMIN";
  const changed = keys.filter((k) => draft[k] !== current.rights[k]);
  const visible = list.filter((x) =>
    (x.name + " " + x.email + " " + role(x.role))
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  async function apply() {
    wait(true);
    say("");
    try {
      const res = await save({ id, rights: draft, version: current.version });
      if (!res.version) return say(res.error || "Не удалось сохранить");
      setList(
        list.map((x) =>
          x.id === id ? { ...x, rights: draft, version: res.version! } : x,
        ),
      );
      say("Права сохранены. Новые настройки уже действуют.");
    } catch {
      say("Ошибка соединения. Обновите страницу.");
    } finally {
      wait(false);
    }
  }
  return (
    <main className="pr">
      <header>
        <strong>
          artisan<span>.</span>
        </strong>{" "}
        / Товары / Доступ {demo && <b>Локальная база</b>}
      </header>
      <div className="pr-head">
        <h1>Права сотрудников</h1>
        {/* Shared with the standalone preview. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/admin/products/table">
          <ArrowLeft size={16} />К товарам
        </a>
      </div>
      <div className="pr-layout">
        <aside>
          <h2>
            Сотрудники <small>{list.length}</small>
          </h2>
          <label>
            <Search size={17} />
            <input
              type="search"
              placeholder="Имя, почта или роль"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {visible.map((x) => (
            <button
              disabled={busy}
              key={x.id}
              aria-pressed={id === x.id}
              onClick={() => {
                if (
                  id === x.id ||
                  (changed.length &&
                    !confirm("Сбросить несохранённые изменения?"))
                )
                  return;
                select(x.id);
                set(x.rights);
                say("");
              }}
            >
              <i>{x.name.slice(0, 1)}</i>
              <span>
                {x.name}
                <small>{role(x.role)}</small>
              </span>
              {x.role === "SUPER_ADMIN" ? (
                <LockKeyhole size={15} />
              ) : (
                <small>{keys.filter((k) => x.rights[k]).length}/5</small>
              )}
            </button>
          ))}
          {!visible.length && <p>Сотрудник не найден</p>}
        </aside>
        <section>
          <div className="pr-person">
            <div>
              <h2>{current.name}</h2>
              <small>{current.email}</small>
            </div>
            {demo && <a href={"/try/" + id}>Открыть от его имени →</a>}
          </div>
          <div className="pr-tools">
            <ShieldCheck size={17} />
            <b>{fixed ? "Полный доступ защищён" : "Доступ к товарам"}</b>
            {!fixed && (
              <>
                <button
                  disabled={busy}
                  onClick={() => {
                    set(none);
                    say("");
                  }}
                >
                  Только просмотр
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    set(full);
                    say("");
                  }}
                >
                  Все права
                </button>
              </>
            )}
          </div>
          {keys.map((k) => {
            const Icon = icons[k];
            return (
              <label key={k} className="pr-line">
                <Icon size={19} />
                <span>
                  {labels[k]}
                  <small>{notes[k]}</small>
                </span>
                <input
                  aria-label={labels[k]}
                  type="checkbox"
                  role="switch"
                  checked={draft[k]}
                  disabled={busy || fixed}
                  onChange={(e) => {
                    set({ ...draft, [k]: e.target.checked });
                    say("");
                  }}
                />
              </label>
            );
          })}
          <p>
            Для отмены всей массовой операции нужны оба разрешения и доступ ко
            всем затронутым полям. Создание, копирование и удаление требуют прав
            на карточки, цены и остатки.
          </p>
          {!fixed && (
            <footer>
              <small role="status">
                {msg ||
                  (changed.length
                    ? "Изменено прав · " + changed.length
                    : "Нет несохранённых изменений")}
              </small>
              <button
                disabled={busy || !changed.length}
                onClick={() => {
                  set(current.rights);
                  say("");
                }}
              >
                Сбросить
              </button>
              <button disabled={busy || !changed.length} onClick={apply}>
                <Check size={16} />
                {busy ? "Сохранение…" : "Сохранить права"}
              </button>
            </footer>
          )}
        </section>
      </div>
    </main>
  );
}
