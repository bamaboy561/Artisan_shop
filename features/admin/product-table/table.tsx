"use client";
import { useState, useEffect } from "react";
import {
  Search,
  Save,
  ImagePlus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Undo2,
  Plus,
  Trash2,
  Star,
  History,
  ListChecks,
  X,
  SlidersHorizontal,
} from "lucide-react";
import {
  fields,
  missing,
  validate,
  type Item,
  type Brand,
  type Fields,
  type Save as SaveChanges,
} from "./model";
import "./table.css";
import BulkPanel from "./bulk-panel";

function Photo({ src }: { src: string }) {
  const [broken, set] = useState(false);
  return !src || broken ? (
    <ImagePlus size={20} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- Admin photos come from arbitrary supplier domains.
    <img src={src} alt="" loading="lazy" onError={() => set(true)} />
  );
}
// Full document navigation lets beforeunload protect draft rows.
const catalogPath = "/admin/products";
const labels = [
  "Все товары",
  "Без фото",
  "Без бренда",
  "Без характеристик",
  "Без цены",
  "Без остатка",
  "Заполнены",
  "Изменены",
];
const keys = ["", "Фото", "Бренд", "Характеристики", "Цена", "Остаток"];
const num = (v: number) => v.toLocaleString("ru-RU");
import {
  keys as rightKeys,
  labels as rightLabels,
  type Rights,
} from "./rights";
export default function Table({
  rights,
  owner = false,
  identity,
  items,
  brands,
  sections,
  save,
  disk = false,
  demo = false,
  thumbs = {},
}: {
  rights: Rights;
  owner?: boolean;
  identity?: string;
  items: Item[];
  brands: Brand[];
  sections: Brand[];
  save: SaveChanges;
  thumbs?: Record<string, string>;
  disk?: boolean;
  demo?: boolean;
}) {
  const [rows, setRows] = useState(items),
    [draft, setDraft] = useState<Record<string, Fields>>({}),
    [q, query] = useState(""),
    [brand, filterBrand] = useState(""),
    [cat, category] = useState(""),
    [tab, choose] = useState(0),
    [page, jump] = useState(0),
    [open, expand] = useState(""),
    [msg, notify] = useState(""),
    [busy, lock] = useState(false);
  const [picked, pick] = useState(new Set<string>()),
    [panel, showPanel] = useState(false);
  const count = Object.keys(draft).length;
  useEffect(() => {
    if (!count && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [count, busy]);
  function edit(x: Item, patch: Partial<Fields>) {
    setDraft((old) => {
      const next = { ...old },
        v = { ...(old[x.id] || fields(x)), ...patch };
      if (JSON.stringify(v) === JSON.stringify(fields(x))) delete next[x.id];
      else next[x.id] = v;
      return next;
    });
    notify("");
  }
  function reset() {
    query("");
    filterBrand("");
    category("");
    choose(0);
    jump(0);
  }
  const names = new Map(brands.map((b) => [b.id, b.name]));
  const categories = [...new Set(rows.map((x) => x.category))].sort();
  const list = rows.filter(
    (x) =>
      (!brand || x.brandId === brand) &&
      (!cat || cat === x.category) &&
      q
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((t) =>
          [x.sku, x.name, names.get(x.brandId), x.category]
            .join(" ")
            .toLowerCase()
            .includes(t),
        ),
  );
  const groups = labels.map((_, i) =>
    i === 7
      ? rows.filter((x) => draft[x.id])
      : i === 0
        ? list
        : list.filter((x) =>
            i === 6 ? !missing(x).length : missing(x).includes(keys[i]),
          ),
  );
  const visible = groups[tab],
    last = Math.max(0, Math.ceil(visible.length / 25) - 1),
    p = Math.min(last, page);
  const slice = visible.slice(p * 25, p * 25 + 25);
  const selected = rows.filter((x) => picked.has(x.id));
  const here = visible.filter((x) => picked.has(x.id)).length;
  const all = slice.length > 0 && slice.every((x) => picked.has(x.id));
  function toggleRows(group: Item[], on: boolean) {
    const next = new Set(picked);
    for (const x of group) {
      if (on) next.add(x.id);
      else next.delete(x.id);
    }
    pick(next);
    notify("");
  }
  function finish(saved: Item[]) {
    const results = new Map(saved.map((x) => [x.id, x]));
    setRows((old) => old.map((x) => results.get(x.id) || x));
    pick(new Set());
    showPanel(false);
    notify("Сохранено товаров · " + saved.length);
  }
  async function submit(one?: string) {
    const patches = rows.filter((x) => draft[x.id] && (!one || x.id === one));
    for (const x of patches) {
      const error = validate(draft[x.id], x);
      if (error) {
        notify(x.sku + " · " + error);
        return;
      }
    }
    if (!patches.length) return;
    lock(true);
    notify("");
    try {
      const res = await save(
        patches.map((x) => ({ id: x.id, stamp: x.stamp, fields: draft[x.id] })),
      );
      if (res.error) {
        notify(res.error);
        return;
      }
      const changed = new Map(res.saved.map((x) => [x.id, x]));
      setRows((old) => old.map((x) => changed.get(x.id) || x));
      setDraft((old) =>
        Object.fromEntries(
          Object.entries(old).filter(([id]) => !changed.has(id)),
        ),
      );
      notify("Сохранено товаров · " + changed.size);
    } catch {
      notify("Ошибка связи. Сверьте данные перед повторной записью.");
    } finally {
      lock(false);
    }
  }
  async function upload(x: Item, files: File[]) {
    if (!files.length) return;
    lock(true);
    notify("Загрузка фото…");
    try {
      const photos = [...(draft[x.id] || x).photos];
      for (const file of files) {
        if (
          !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
            file.type,
          ) ||
          file.size > 25 * 1024 * 1024
        )
          throw Error();
        const path =
          "products/table/" +
          crypto.randomUUID() +
          "." +
          file.type.split("/")[1];
        const endpoint = "/api/admin/product-images/upload";
        if (disk || demo) {
          const data = new FormData();
          data.set("file", file);
          data.set("pathname", path);
          const response = await fetch(endpoint, {
            method: "POST",
            body: data,
          });
          if (!response.ok) throw Error();
          photos.push((await response.json()).url);
        } else {
          const { upload } = await import("@vercel/blob/client");
          photos.push(
            (
              await upload(path, file, {
                access: "public",
                handleUploadUrl: endpoint,
              })
            ).url,
          );
        }
      }
      edit(x, { photos });
    } catch {
      notify("Фото не загружено. Проверьте формат и размер до 25 МБ.");
    } finally {
      lock(false);
    }
  }
  return (
    <main className="ptbl">
      <header>
        <strong>
          artisan<i>.</i>
        </strong>
        <span>/</span> Админка <span>/</span> Товары{" "}
        {demo && <b>Локальная база</b>}
      </header>
      {/* Native navigation is intentional so beforeunload protects edits in both the standalone preview and admin. */}
      {/* eslint-disable @next/next/no-html-link-for-pages */}
      <div className="pt-title">
        <h1>
          Товары <small>{num(rows.length)}</small>
        </h1>
        {owner && <a href={catalogPath + "/permissions"}>Права сотрудников</a>}
        {demo && !owner && <a href="/try/owner">Вернуться к настройке прав</a>}
        <a href={catalogPath + "/history"}>
          <History size={17} />
          История
        </a>
        <a href={catalogPath + "/audit"}>
          <ListChecks size={17} />
          Проверка базы
        </a>
        {!demo && <a href={catalogPath}>Создание и импорт</a>}
      </div>
      {/* eslint-enable @next/next/no-html-link-for-pages */}
      {!owner && (
        <p style={{ fontSize: 14, marginBottom: 12 }}>
          {identity && <b>{identity} · </b>}
          {rightKeys
            .filter((k) => rights[k])
            .map((k) => rightLabels[k])
            .join(" · ") || "Только просмотр"}
        </p>
      )}
      <fieldset disabled={busy}>
        <section className="pt-card">
          <nav>
            {labels.map((t, i) => (
              <button
                key={t}
                aria-pressed={i === tab}
                onClick={() => {
                  choose(i);
                  jump(0);
                  if (i === 7) {
                    query("");
                    filterBrand("");
                    category("");
                  }
                }}
              >
                {t} <b>{num(groups[i].length)}</b>
              </button>
            ))}
          </nav>
          <div className="pt-tools">
            <label>
              <Search size={18} />
              <input
                value={q}
                placeholder="Название, артикул или бренд"
                onChange={(e) => {
                  query(e.target.value);
                  jump(0);
                  if (tab === 7) choose(0);
                }}
              />
            </label>
            <select
              aria-label="Категория"
              value={cat}
              onChange={(e) => {
                category(e.target.value);
                jump(0);
                if (tab === 7) choose(0);
              }}
            >
              <option value="">Все категории</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Фильтр по бренду"
              value={brand}
              onChange={(e) => {
                filterBrand(e.target.value);
                jump(0);
                if (tab === 7) choose(0);
              }}
            >
              <option value="">Все бренды</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <button onClick={reset}>Сбросить</button>
          </div>
          <div className="pt-bar">
            <label className="pick-page">
              <input
                type="checkbox"
                aria-label="Выбрать страницу"
                checked={all}
                disabled={!rights.bulk || !slice.length}
                ref={(el) => {
                  if (el)
                    el.indeterminate =
                      !all && slice.some((x) => picked.has(x.id));
                }}
                onChange={(e) => toggleRows(slice, e.target.checked)}
              />
              Страница
            </label>
            {rights.bulk && visible.length > 0 && here < visible.length && (
              <button onClick={() => toggleRows(visible, true)}>
                Выбрать все · {visible.length}
              </button>
            )}
            {selected.length > 0 && (
              <button onClick={() => pick(new Set())}>Снять выбор</button>
            )}

            <span role="status">
              {msg ||
                (selected.length
                  ? "Выбрано · " +
                    selected.length +
                    (selected.length > here
                      ? " (вне фильтра " + (selected.length - here) + ")"
                      : "")
                  : "") ||
                (count
                  ? "Изменено · " + count + " во всей таблице"
                  : "Найдено · " + num(visible.length))}
            </span>
            {selected.length > 0 && (
              <button
                className="pt-save"
                onClick={() => {
                  if (selected.some((x) => draft[x.id])) {
                    notify(
                      "Сохраните или сбросьте черновики выбранных товаров",
                    );
                    return;
                  }
                  showPanel(true);
                }}
              >
                Изменить группу
              </button>
            )}
            {count > 0 && (
              <button
                onClick={() => {
                  if (confirm("Отменить все несохранённые правки?")) {
                    setDraft({});
                    notify("");
                  }
                }}
              >
                <Undo2 size={15} />
                Отменить всё
              </button>
            )}
            {count > 0 && (
              <button
                className="pt-save"
                disabled={!count || count > 100 || (!rights.bulk && count > 1)}
                onClick={() => submit()}
              >
                <Save size={16} />
                Сохранить {count || ""}
              </button>
            )}
          </div>
          {count > 100 && (
            <p>
              За раз можно сохранить до 100 товаров. Сохраните часть строк
              отдельно.
            </p>
          )}
          {panel && (
            <BulkPanel
              rights={rights}
              items={selected}
              catalogs={{ brands, sections }}
              save={save}
              finish={finish}
              close={() => showPanel(false)}
              hidden={selected.length - here}
              demo={demo}
            />
          )}
          <div className="pt-grid pt-head">
            <span>Фото</span>
            <span>Товар / артикул</span>
            <span>Бренд</span>
            <span>Цена, сом</span>
            <span>Остаток, шт.</span>
            <span>Характеристики</span>
            <span>Заполнено</span>
            <span />
          </div>
          {slice.map((x) => {
            const d = draft[x.id] || x,
              m = missing(d),
              score = 100 - m.length * 20,
              isOpen = open === x.id;
            const modify = (v: Partial<Fields>) => edit(x, v);
            function src(url: string) {
              if (demo && thumbs[url]) return thumbs[url];
              return demo &&
                url?.startsWith("/files/") &&
                !url.startsWith("/files/products/table/")
                ? "https://artisan.shop.kg" + url
                : url;
            }
            function toggle() {
              expand(isOpen ? "" : x.id);
            }
            return (
              <article
                key={x.id}
                className={
                  draft[x.id]
                    ? "pt-edited"
                    : picked.has(x.id)
                      ? "pt-picked"
                      : ""
                }
              >
                <div className="pt-grid">
                  <input
                    type="checkbox"
                    disabled={!rights.bulk}
                    aria-label={"Выбрать " + x.sku}
                    checked={picked.has(x.id)}
                    onChange={(e) => toggleRows([x], e.target.checked)}
                  />
                  <button
                    className="pt-photo"
                    title="Фотографии"
                    onClick={toggle}
                  >
                    <Photo key={d.photos[0]} src={src(d.photos[0])} />
                    {d.photos.length > 1 && <small>{d.photos.length}</small>}
                  </button>
                  <button className="pt-name" onClick={toggle}>
                    {x.name}
                    <small>
                      {x.sku} · {x.category}
                    </small>
                  </button>
                  <label>
                    Бренд
                    <select
                      disabled={!rights.edit}
                      aria-label={"Бренд " + x.sku}
                      value={d.brandId}
                      onChange={(e) => modify({ brandId: e.target.value })}
                    >
                      <option value="">Без бренда</option>
                      {brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(["price", "stock"] as const).map((key) => (
                    <label key={key}>
                      {key === "price" ? "Цена, сом" : "Остаток, шт."}
                      <input
                        aria-label={
                          (key === "price" ? "Цена " : "Остаток ") + x.sku
                        }
                        inputMode="numeric"
                        disabled={!rights[key]}
                        value={d[key]}
                        placeholder="—"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void submit(x.id);
                        }}
                        onChange={(e) => modify({ [key]: e.target.value })}
                        aria-invalid={!/^\d*$/.test(d[key])}
                      />
                    </label>
                  ))}
                  <button
                    onClick={toggle}
                    className="pt-spec"
                    aria-expanded={isOpen}
                  >
                    <SlidersHorizontal size={14} />
                    {d.specs.length
                      ? "Параметры · " + d.specs.length
                      : "Добавить"}
                    <ChevronDown size={13} />
                  </button>
                  <button
                    onClick={toggle}
                    className="pt-score"
                    title={m.join(", ") || "Все поля заполнены"}
                  >
                    <span>{score}%</span>
                    <i>
                      <b
                        style={{
                          width: score + "%",
                          background: score === 100 ? "#207657" : "#d98b2c",
                        }}
                      />
                    </i>
                  </button>
                  <div className="pt-actions">
                    {draft[x.id] && (
                      <>
                        <button
                          title="Сохранить строку"
                          onClick={() => submit(x.id)}
                        >
                          <Check size={17} />
                        </button>
                        <button
                          title="Сбросить строку"
                          onClick={() => modify(fields(x))}
                        >
                          <Undo2 size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {isOpen && (
                  <section className="pt-detail">
                    <div className="pt-wide">
                      <b>
                        {m.length
                          ? "Не заполнено · " + m.join(", ")
                          : "Все пять пунктов заполнены"}
                      </b>
                      <button title="Закрыть" onClick={toggle}>
                        <X size={18} />
                      </button>
                    </div>
                    <fieldset disabled={!rights.edit}>
                      <h3>Фотографии</h3>
                      <div className="pt-pics">
                        {d.photos.map((url, i) => (
                          <div key={url + i}>
                            <Photo src={src(url)} />
                            <div>
                              <button
                                title="Сделать главным"
                                onClick={() =>
                                  modify({
                                    photos: [
                                      url,
                                      ...d.photos.filter((_, j) => i !== j),
                                    ],
                                  })
                                }
                              >
                                <Star
                                  size={15}
                                  fill={i === 0 ? "#e79831" : "none"}
                                />
                              </button>
                              <button
                                title="Убрать фото"
                                onClick={() =>
                                  modify({
                                    photos: d.photos.filter((_, j) => i !== j),
                                  })
                                }
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                        <label>
                          <ImagePlus size={20} />
                          Загрузить
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/avif,image/webp"
                            multiple
                            onChange={(e) => {
                              void upload(x, Array.from(e.target.files || []));
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                      <small>
                        Звёздочка выбирает главное фото. До 25 МБ на файл.
                      </small>
                    </fieldset>
                    <fieldset disabled={!rights.edit}>
                      <h3>Характеристики</h3>
                      {d.specs.map((s, i) => (
                        <div className="pt-pair" key={i}>
                          {(["name", "value"] as const).map((k) => (
                            <input
                              key={k}
                              placeholder={
                                k === "name" ? "Параметр" : "Значение"
                              }
                              value={s[k]}
                              onChange={(e) =>
                                modify({
                                  specs: d.specs.map((v, j) =>
                                    i === j ? { ...v, [k]: e.target.value } : v,
                                  ),
                                })
                              }
                            />
                          ))}
                          <button
                            title="Удалить характеристику"
                            onClick={() =>
                              modify({
                                specs: d.specs.filter((_, j) => i !== j),
                              })
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                      <button
                        onClick={() =>
                          modify({
                            specs: [...d.specs, { name: "", value: "" }],
                          })
                        }
                      >
                        <Plus size={16} />
                        Добавить характеристику
                      </button>
                    </fieldset>
                    <div className="pt-wide">
                      <small>
                        Пустой остаток включает ручной статус. Ноль означает
                        отсутствие товара.
                      </small>
                      {!demo && (
                        <a
                          href={"/admin/products/" + x.id}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Карточка ↗
                        </a>
                      )}
                    </div>
                  </section>
                )}
              </article>
            );
          })}
          {!visible.length && (
            <p>
              Нет товаров в этой выборке.{" "}
              <button onClick={reset}>Все товары</button>
            </p>
          )}
          <footer>
            <button
              disabled={!p}
              onClick={() => {
                jump(p - 1);
                window.scrollTo(0, 0);
              }}
            >
              <ChevronLeft size={16} />
              Назад
            </button>
            {p + 1} / {last + 1}
            <button
              disabled={p === last}
              onClick={() => {
                jump(p + 1);
                window.scrollTo(0, 0);
              }}
            >
              Далее
              <ChevronRight size={16} />
            </button>
          </footer>
        </section>
      </fieldset>
    </main>
  );
}
