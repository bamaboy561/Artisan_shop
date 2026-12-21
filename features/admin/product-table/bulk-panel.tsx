"use client";
import { useEffect, useRef, useState } from "react";
import { X, ArrowRight, Plus, Trash2, Check } from "lucide-react";
import {
  preview,
  checkPlan,
  type Plan,
  type Catalogs,
  type Rule,
} from "./bulk";
import type { Item, Save } from "./model";

import type { Rights } from "./rights";
export default function BulkPanel({
  rights,
  items,
  catalogs,
  save,
  finish,
  close,
  hidden,
  demo,
}: {
  rights: Rights;
  items: Item[];
  catalogs: Catalogs;
  save: Save;
  finish: (rows: Item[]) => void;
  close: () => void;
  hidden: number;
  demo: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [plan, set] = useState<Plan>({
      percent: "",
      brand: "",
      category: "",
      rules: [],
    }),
    [confirm, review] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [limit, more] = useState(30),
    [skip, exclude] = useState(new Set<string>());
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const invalid = checkPlan(plan, catalogs);
  const rows = invalid ? [] : items.map((x) => preview(x, plan, catalogs));
  const included = rows.filter((r) => !skip.has(r.x.id)),
    changed = included.filter((r) => r.changes.length);
  const blocked = included.some((r) => r.error);
  const applied = confirm ? changed : rows;
  function update(v: Partial<Plan>) {
    set({ ...plan, ...v });
    fail("");
  }
  function patch(i: number, v: Partial<Rule>) {
    update({ rules: plan.rules.map((r, j) => (i === j ? { ...r, ...v } : r)) });
  }
  async function apply() {
    if (busy || invalid || blocked || !changed.length) return;
    wait(true);
    try {
      const res = await save({
        plan,
        targets: changed.map(({ x }) => ({ id: x.id, stamp: x.stamp })),
      });
      if (res.error) {
        fail(res.error);
        return;
      }
      finish(res.saved);
    } catch {
      fail("Связь прервалась. Проверьте результат перед повторной записью.");
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      className="pt-bulk"
      ref={ref}
      aria-label="Массовое редактирование"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="bulk-top">
        <div>
          <h2>
            {confirm ? "Подтверждение изменений" : "Массовое редактирование"}
          </h2>
          <small>
            {demo ? "Локальная база · " : ""}Выбрано {items.length}{" "}
            {hidden > 0 && " · вне текущего фильтра " + hidden}
          </small>
        </div>
        <button disabled={busy} onClick={close} aria-label="Закрыть">
          <X size={20} />
        </button>
      </div>
      <div className="bulk-body" key={String(confirm)}>
        {!confirm && (
          <section className="bulk-settings">
            <div className="bulk-options">
              <label>
                Изменение цены, %
                <input
                  placeholder="+10 или −5"
                  disabled={!rights.price}
                  value={plan.percent}
                  onChange={(e) =>
                    update({ percent: e.target.value.replace("−", "-").trim() })
                  }
                />
              </label>
              <label>
                Новый бренд
                <select
                  disabled={!rights.edit}
                  value={plan.brand}
                  onChange={(e) => update({ brand: e.target.value })}
                >
                  <option value="">Не менять</option>
                  <option value="-">Убрать бренд</option>
                  {catalogs.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Новая категория
                <select
                  disabled={!rights.edit}
                  value={plan.category}
                  onChange={(e) => update({ category: e.target.value })}
                >
                  <option value="">Не менять</option>
                  {catalogs.sections.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <small>
              От текущей цены, до целого сома. Пустые и нулевые цены
              пропускаются.
            </small>
            <datalist id="pt-keys">
              {[...new Set(items.flatMap((x) => x.specs.map((s) => s.name)))]
                .sort()
                .map((k) => (
                  <option key={k} value={k} />
                ))}
            </datalist>
            {plan.rules.map((r, i) => (
              <div key={i} className="bulk-rule">
                <input
                  list="pt-keys"
                  placeholder="Характеристика"
                  value={r.name}
                  onChange={(e) => patch(i, { name: e.target.value })}
                />
                <select
                  aria-label="Режим характеристики"
                  value={r.mode}
                  onChange={(e) =>
                    patch(i, { mode: e.target.value as Rule["mode"] })
                  }
                >
                  <option value="fill">Только пропуски</option>
                  <option value="set">Добавить или заменить</option>
                  <option value="remove">Удалить из карточек</option>
                </select>
                {r.mode !== "remove" ? (
                  <input
                    placeholder="Значение"
                    value={r.value}
                    onChange={(e) => patch(i, { value: e.target.value })}
                  />
                ) : (
                  <small>Удаление у выбранных товаров</small>
                )}
                <button
                  aria-label="Убрать правило"
                  onClick={() =>
                    update({ rules: plan.rules.filter((_, j) => j !== i) })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              className="bulk-add"
              disabled={!rights.edit || plan.rules.length >= 30}
              onClick={() =>
                update({
                  rules: [...plan.rules, { mode: "fill", name: "", value: "" }],
                })
              }
            >
              <Plus size={16} />
              Добавить характеристику
            </button>
          </section>
        )}
        <div className="bulk-summary">
          <b>
            {confirm ? "Будет записано" : "Предпросмотр"} · {changed.length} из{" "}
            {items.length}
          </b>
          <small>
            {invalid ||
              "Без изменений · " +
                (included.length - changed.length) +
                "   /   Исключено · " +
                skip.size}
          </small>
        </div>
        {!changed.length && !invalid && !blocked && !skip.size ? (
          <p>
            Задайте изменения выше. Здесь появятся старые и новые значения по
            каждому товару.
          </p>
        ) : (
          applied.slice(0, limit).map(({ x, changes, note, error }) => (
            <div
              key={x.id}
              className={"bulk-line " + (skip.has(x.id) ? "bulk-skip" : "")}
            >
              <label>
                {!confirm && (
                  <input
                    type="checkbox"
                    checked={!skip.has(x.id)}
                    onChange={() => {
                      const n = new Set(skip);
                      if (!n.delete(x.id)) n.add(x.id);
                      exclude(n);
                    }}
                  />
                )}
                <span>
                  {x.name}
                  <small>{x.sku}</small>
                </span>
              </label>
              <div>
                {changes.map((c, i) => (
                  <div className="bulk-diff" key={i}>
                    <small>{c.key}</small>
                    <span>{c.before}</span>
                    <ArrowRight size={14} />
                    <b>{c.after}</b>
                  </div>
                ))}
                {error ? (
                  <strong>{error}</strong>
                ) : note ? (
                  <small>{note}</small>
                ) : (
                  !changes.length && <small>Без изменений</small>
                )}
              </div>
            </div>
          ))
        )}
        {applied.length > limit && (
          <button onClick={() => more(limit + 50)}>
            Показать ещё · осталось {applied.length - limit}
          </button>
        )}
      </div>
      {(error || blocked || invalid) && (
        <div role="alert">
          {error ||
            invalid ||
            "Исправьте ошибки или снимите отметку с проблемных товаров"}
        </div>
      )}
      <div className="bulk-bottom">
        <button
          disabled={busy}
          onClick={() => (confirm ? review(false) : close())}
        >
          {confirm ? "Назад" : "Отмена"}
        </button>
        <button
          className="pt-save"
          disabled={!!invalid || busy || blocked || !changed.length}
          onClick={() => (confirm ? apply() : review(true))}
        >
          {confirm ? <Check size={16} /> : <ArrowRight size={16} />}
          {busy
            ? "Сохраняем…"
            : confirm
              ? "Подтвердить запись · " + changed.length
              : "Проверить изменения"}
        </button>
      </div>
    </dialog>
  );
}
