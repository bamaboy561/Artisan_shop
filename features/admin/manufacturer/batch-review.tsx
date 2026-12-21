"use client";
import AuditControls from "./audit-controls";
import type { Commit, HistoryEntry } from "./batch-types";
import { useState } from "react";
import {
  ArrowUpRight,
  ImagePlus,
  Tags,
  ListChecks,
  Search,
  Check,
  ChevronDown,
  Download,
  Undo2,
  Layers3,
} from "lucide-react";
import { fill, type Row } from "./batch-types";
import "./batch.css";
const num = (n: number) => n.toLocaleString("ru-RU");
const priority = (r: Row) =>
  r.changes.some((c) => c.type === "photo")
    ? 0
    : r.changes.some((c) => c.type === "brand")
      ? 1
      : r.changes.length
        ? 2
        : 3;
const brandOf = (r: Row) => r.brand || "Без бренда";
const tabs = [
  "К заполнению",
  "Все товары",
  "Расхождения",
  "Образцы",
  "Вручную",
  "Заполнено",
  "Без фото",
  "Без бренда",
];
export default function BatchReview({
  rows,
  previews,
  commit,
  history = [],
}: {
  rows: Row[];
  commit?: Commit;
  history?: HistoryEntry[];
  previews?: Record<string, string>;
}) {
  const [q, query] = useState(""),
    [brand, choose] = useState(""),
    [tab, setTab] = useState(0),
    [limit, more] = useState(24),
    [done, save] = useState<string[]>([]),
    [skip, exclude] = useState<string[]>([]),
    [field, select] = useState("");
  const [batch, setBatch] = useState<string[] | null>(null);
  const used = new Set(done),
    excluded = new Set(skip);
  const brands = [...new Set(rows.map(brandOf))].sort();
  const filtered = rows.filter(
    (r) =>
      (!brand || brand === brandOf(r)) &&
      (!field || r.changes.some((c) => c.type === field)) &&
      (!q.trim() ||
        [r.sku, r.name, r.brand, r.category]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())),
  );
  const logged = new Set(
    batch ?? history.filter((h) => !h.undone).flatMap((h) => h.skus),
  );
  const groups = [
    filtered.filter((r) => r.changes.length && !used.has(r.sku)),
    filtered,
    filtered.filter((r) => r.issues.length),
    filtered.filter((r) => r.sample),
    filtered.filter((r) => r.manual),
    filtered.filter((r) => (commit ? logged.has(r.sku) : used.has(r.sku))),
    filtered.filter((r) => !(used.has(r.sku) ? fill(r) : r).image),
    filtered.filter((r) => !(used.has(r.sku) ? fill(r) : r).brand),
  ];
  const visible = groups[tab].sort((a, b) => priority(a) - priority(b));
  const selected = visible.filter(
    (r) =>
      !(commit && tab === 5) &&
      !used.has(r.sku) &&
      !excluded.has(r.sku) &&
      r.changes.length,
  );
  const fields = selected
    .flatMap((r) => r.changes)
    .filter((c) => !commit || !field || c.type === field);
  function download() {
    const products = rows.map((r) =>
      fill(used.has(r.sku) ? r : { ...r, changes: [] }),
    );
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              products,
              applied: done.map((sku) => ({
                sku,
                changes: rows.find((r) => r.sku === sku)?.changes,
                sourceUrl: rows.find((r) => r.sku === sku)?.url,
              })),
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "Artisan-catalog.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <main className="mass">
      <header>
        <strong>
          artisan<span>.</span>
        </strong>{" "}
        /{" "}
        <a
          href={
            previews
              ? commit
                ? "/admin/products"
                : "Artisan-Admin-Check.html"
              : "/admin/products"
          }
        >
          Товары
        </a>{" "}
        / Проверка базы{" "}
        <b>
          {previews
            ? commit
              ? "Локальная база"
              : "Локальная копия"
            : "Админка"}
        </b>
      </header>
      <div className="mass-title">
        <div>
          <h1>Проверка каталога</h1>
          <p>
            Проверено {num(rows.length)} товаров по сохранённым источникам.
            Заполненные поля сохранятся без изменений.
          </p>
        </div>
        {!commit && (
          <button
            className="mass-go"
            disabled={!selected.length}
            onClick={() => {
              save([...done, ...selected.map((x) => x.sku)]);
              setTab(5);
              more(24);
            }}
          >
            <Check size={18} />
            Заполнить в копии · {num(selected.length)}
          </button>
        )}
      </div>
      {commit && (
        <AuditControls
          commit={commit}
          local={!!previews}
          history={history}
          selected={selected}
          field={field}
          show={(skus) => {
            query("");
            choose("");
            select("");
            setBatch(skus);
            setTab(5);
            more(24);
          }}
        />
      )}
      {done.length > 0 && (
        <aside role="status">
          Обновлено в копии · {num(done.length)}{" "}
          <button onClick={download}>
            <Download size={16} />
            Скачать JSON
          </button>
          <button
            onClick={() => {
              save([]);
              setTab(0);
              more(24);
            }}
          >
            <Undo2 size={16} />
            Отменить всё
          </button>
        </aside>
      )}
      <section className="mass-stats">
        {(
          [
            ["", "Выбрано товаров", Layers3],
            ["photo", "Фото", ImagePlus],
            ["brand", "Бренды", Tags],
            ["spec", "Характеристики", ListChecks],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={String(k)}
            className={field === k ? "chosen" : ""}
            onClick={() => {
              select(field === k ? "" : String(k));
              setTab(0);
              more(24);
            }}
          >
            <Icon size={21} />
            <span>
              {String(label)}
              <strong>
                {num(
                  k
                    ? fields.filter((c) => c.type === k).length
                    : selected.length,
                )}
              </strong>
            </span>
          </button>
        ))}
      </section>
      <section className="mass-panel">
        <nav>
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                setBatch(null);
                more(24);
              }}
            >
              {commit && i === 5 ? (batch ? "Операция" : "Из истории") : t}{" "}
              <small>{num(groups[i].length)}</small>
            </button>
          ))}
        </nav>
        <div className="mass-tools">
          <label>
            <Search size={17} />
            <input
              placeholder="Название или артикул"
              value={q}
              onChange={(e) => {
                query(e.target.value);
                more(24);
              }}
            />
          </label>
          <select
            aria-label="Производитель"
            value={brand}
            onChange={(e) => {
              choose(e.target.value);
              select("");
              setTab(e.target.value === "Albero" ? 4 : 1);
              more(24);
            }}
          >
            <option value="">Все бренды</option>
            {brands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
          <button
            onClick={() => {
              choose("");
              query("");
              select("");
              setTab(0);
              more(24);
              exclude([]);
            }}
          >
            Сбросить
          </button>
        </div>
        <p className="mass-note">
          {
            [
              commit
                ? field
                  ? "В запись попадёт только выбранный тип данных. Остальные поля сохранятся."
                  : "Отмечены все подходящие товары. Для записи только фото, брендов или характеристик выберите нужный блок выше."
                : "Фильтры отбирают товары. Для отмеченных товаров заполнятся все предложенные поля, включая строки ниже.",
              "Нажмите на строку для просмотра источников и полей. Отсутствие совпадения не означает, что карточка полная.",
              "Автозаполнение приостановлено для этих товаров.",
              "Образцы декоров показаны для сравнения. Они не заменят фото товара.",
              "Albero заполняет менеджер. Эти товары исключены из автозаполнения.",
              commit
                ? "Текущее состояние карточек из истории. Откройте строку, чтобы увидеть значения."
                : "Изменения доступны в этой вкладке до перезагрузки. Скачайте результат для сохранения.",
              "Товары без фото в текущей копии, включая образцы и ручной ввод.",
              "Товары без бренда в текущей копии.",
            ][tab]
          }
        </p>
        {!visible.length && (
          <p className="mass-note">Нет товаров по выбранным условиям</p>
        )}
        {visible.slice(0, limit).map((r) => {
          const applied = used.has(r.sku),
            pic = r.changes.find((c) => c.type === "photo")?.value || r.sample;
          return (
            <div key={r.sku} className="mass-line">
              <input
                type="checkbox"
                aria-label={"Выбрать " + r.sku}
                checked={
                  !(commit && tab === 5) &&
                  !!r.changes.length &&
                  !excluded.has(r.sku)
                }
                disabled={
                  !r.changes.length || applied || (!!commit && tab === 5)
                }
                onChange={(e) =>
                  exclude(
                    e.target.checked
                      ? skip.filter((s) => s !== r.sku)
                      : [...skip, r.sku],
                  )
                }
              />
              <details>
                <summary>
                  {pic && (
                    <span
                      className="mass-img"
                      role="img"
                      aria-label={r.sample ? "Образец" : "Фото производителя"}
                      style={{
                        backgroundImage:
                          "url(" +
                          JSON.stringify(previews?.[r.sku] || pic) +
                          ")",
                      }}
                    />
                  )}
                  <span className="mass-name">
                    {r.name}
                    <small>
                      {applied ? brandOf({ ...r, ...fill(r) }) : brandOf(r)} ·{" "}
                      {r.sku} · {r.category}
                    </small>
                  </span>
                  <span className="mass-tag">
                    {applied
                      ? "Заполнено"
                      : r.manual
                        ? "Менеджер"
                        : r.issues.length
                          ? "Проверить"
                          : r.changes.length
                            ? [
                                pic && !r.sample ? "Фото" : "",
                                r.changes.some((c) => c.type === "brand")
                                  ? "Бренд"
                                  : "",
                                r.changes.some((c) => c.type === "spec")
                                  ? "Хар-ки +" +
                                    r.changes.filter((c) => c.type === "spec")
                                      .length
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : "Нет предложений"}
                  </span>
                  <ChevronDown size={16} />
                </summary>
                <div className="mass-info">
                  {commit && (
                    <>
                      {!previews && (
                        <a
                          href={"/admin/products/" + r.id}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Открыть карточку ↗
                        </a>
                      )}
                      <p>
                        В карточке · {r.brand || "Без бренда"} · {r.format}
                      </p>
                      {r.image && (
                        <p>
                          {previews && previews[r.sku] ? (
                            <span
                              className="mass-img"
                              style={{
                                display: "block",
                                backgroundImage:
                                  "url(" +
                                  JSON.stringify(previews[r.sku]) +
                                  ")",
                              }}
                            />
                          ) : null}
                          {r.image.startsWith("https://") ? (
                            <a href={r.image} target="_blank" rel="noreferrer">
                              Текущее фото ↗
                            </a>
                          ) : (
                            "Фото добавлено"
                          )}
                        </p>
                      )}
                      {Object.entries(r.attributes).map(([k, v]) => (
                        <div key={k}>
                          <span>{k}</span>
                          <strong>{v}</strong>
                          <small>Сохранено</small>
                        </div>
                      ))}
                    </>
                  )}
                  {r.url && (
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.kind} · {new URL(r.url).hostname}{" "}
                      {new URL(r.url).hash.replace("#page=", "стр. ")}{" "}
                      <ArrowUpRight size={14} />
                    </a>
                  )}
                  {r.issues.map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                  {r.sample && (
                    <a href={r.sample} target="_blank" rel="noreferrer">
                      Только образец декора ↗
                    </a>
                  )}
                  {!r.image && !pic && <p>Фото отсутствует</p>}
                  {!r.changes.length && !r.issues.length && (
                    <p>
                      {r.manual
                        ? "Ввод вручную"
                        : "Нет новых подтверждённых полей"}
                    </p>
                  )}
                  {r.changes
                    .filter((c) => !commit || !field || c.type === field)
                    .map((c) => (
                      <div key={c.key}>
                        <span>{c.key}</span>
                        <strong>
                          {applied ? "✓ " : "Пусто → "}
                          {c.type === "photo" ? (
                            <a href={c.value} target="_blank" rel="noreferrer">
                              Фото товара ↗
                            </a>
                          ) : (
                            c.value
                          )}
                        </strong>
                        <small>{c.source}</small>
                      </div>
                    ))}
                </div>
              </details>
            </div>
          );
        })}
        {limit < visible.length && (
          <button className="mass-more" onClick={() => more(limit + 36)}>
            Показать ещё · осталось {num(visible.length - limit)}
          </button>
        )}
      </section>
    </main>
  );
}
