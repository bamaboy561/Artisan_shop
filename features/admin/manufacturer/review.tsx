"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { SearchCheck, ExternalLink, RefreshCw } from "lucide-react";
import type { Match, Result } from "./parse";
import "./review.css";

type Fields = { brandId: string; attributes: string; images: string[] };
type Props = Fields & {
  sku: string;
  name: string;
  category: string;
  brands: { id: string; name: string }[];
  apply: (next: Fields) => void;
};
type Change = {
  key: string;
  label: string;
  before: string;
  after: string;
  line?: number;
};
const normalize = (s: string) =>
  s.toLowerCase().trim().replace(/ё/g, "е").replace(/\s+/g, " ");
export function changes(p: Props, m: Match) {
  const items: Change[] = [];
  const lines = p.attributes.split(/\r?\n/);
  const brand = p.brands.find((b) => normalize(b.name) === normalize(m.brand));
  if (m.kind === "sku" && brand && p.brandId !== brand.id)
    items.push({
      key: "brand",
      label: "Бренд",
      before: p.brands.find((b) => b.id === p.brandId)?.name || "",
      after: brand.name,
    });
  if (m.photo && !p.images.some((v) => v.trim() === m.photo))
    items.push({
      key: "photo",
      label:
        m.kind === "decor"
          ? "Образец декора"
          : m.brand === "Nuomi"
            ? "Фото серии"
            : "Фото производителя",
      before: p.images.some((v) => v.trim()) ? "Добавить к имеющимся" : "",
      after: m.photo,
    });
  for (const [label, after] of Object.entries(m.specs)) {
    const indices = lines.flatMap((line, i) =>
      normalize(line.split(/[:=]/)[0]) === normalize(label) ? [i] : [],
    );
    const line = indices[0] ?? -1;
    const before =
      line < 0 ? "" : lines[line].replace(/^[^:=]*[:=]/, "").trim();
    if (indices.length <= 1 && after && normalize(before) !== normalize(after))
      items.push({ key: "field-" + label, label, before, after, line });
  }
  return items;
}
export function merge(p: Props, m: Match, selected: Change[]): Fields {
  let brandId = p.brandId;
  const images = [...p.images],
    lines = p.attributes ? p.attributes.split(/\r?\n/) : [];
  for (const c of selected) {
    if (c.key === "brand")
      brandId =
        p.brands.find((b) => normalize(b.name) === normalize(m.brand))?.id ||
        brandId;
    else if (c.key === "photo") {
      const i = images.findIndex((v) => !v.trim());
      if (i === -1) images.push(c.after);
      else images[i] = c.after;
    } else if (c.line !== undefined) {
      const value = c.label + ": " + c.after;
      if (c.line < 0) lines.push(value);
      else lines[c.line] = value;
    }
  }
  return { brandId, images, attributes: lines.join("\n") };
}
function Proposal({ p, m }: { p: Props; m: Match }) {
  const [choice, choose] = useState<Record<string, boolean>>({}),
    [message, setMessage] = useState(""),
    [hidden, hide] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<"waiting" | "ok" | "failed">(
    "waiting",
  );
  const items = changes(p, m);
  const key = (c: Change) => JSON.stringify([c.key, c.before, c.after]);
  const selected = items.filter((c) => choice[key(c)]);
  const conflict =
    p.brandId &&
    m.kind === "sku" &&
    !p.brands.some(
      (b) => b.id === p.brandId && normalize(b.name) === normalize(m.brand),
    );
  const incompatible =
    m.kind === "sku" && /кромк|лдсп|столешниц|мдф/i.test(p.category);
  const edge = m.kind === "decor" && /кромк/i.test(p.category + " " + p.name);
  const rows =
    edge || photoStatus !== "ok"
      ? items.filter((c) => c.key !== "photo")
      : items;
  const related = rows.some((c) => c.label === "Нагрузка" && c.before);
  const allowBlank = (c: Change) =>
    !c.before && !(related && c.label === "Класс нагрузки");
  const accepted = selected.filter((c) => rows.includes(c));
  if (hidden)
    return (
      <button type="button" onClick={() => hide(false)}>
        Вернуть предложение · {m.brand}
      </button>
    );
  return (
    <div className="mf-proposal">
      <div className="mf-title">
        {m.photo && !edge && (
          <img
            src={m.photo}
            referrerPolicy="no-referrer"
            alt="Образец"
            onLoad={() => setPhotoStatus("ok")}
            onError={(e) => {
              e.currentTarget.hidden = true;
              setPhotoStatus("failed");
            }}
          />
        )}
        <div>
          <strong>
            {m.brand} · {m.sku}
          </strong>
          <p>{m.title}</p>
          <a href={m.url} target="_blank" rel="noreferrer">
            Источник <ExternalLink size={14} />
          </a>{" "}
          · {m.cached ? "Сохранённая копия" : "Проверено на сайте"}
        </div>
      </div>
      {photoStatus === "failed" && !edge && (
        <p className="mf-alert">Изображение недоступно. Ссылку не добавляем.</p>
      )}
      {m.kind === "decor" && (
        <p className="mf-alert">
          Совпадение по коду декора. Проверьте название и оттенок. Бренд изделия
          не подтверждён.
        </p>
      )}
      {conflict && (
        <p className="mf-alert">
          Выбран другой бренд. Сверьте артикул и производителя перед
          применением.
        </p>
      )}
      {incompatible && (
        <p className="mf-alert">
          Категория материала не соответствует фурнитуре. Проверьте категорию.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {rows.length ? (
        <>
          <div className="mf-controls mf-choose">
            <button
              type="button"
              onClick={() =>
                choose(
                  Object.fromEntries(rows.map((c) => [key(c), allowBlank(c)])),
                )
              }
            >
              Выбрать пустые поля
            </button>
            <button type="button" onClick={() => choose({})}>
              Снять выбор
            </button>
          </div>
          <div className="mf-controls">
            <button
              className="mf-apply"
              type="button"
              disabled={
                !accepted.length ||
                incompatible ||
                (!!conflict && !accepted.some((c) => c.key === "brand"))
              }
              onClick={() => {
                p.apply(merge(p, m, accepted));
                choose({});
                setMessage(
                  "Внесено в форму · " +
                    accepted.length +
                    ". Чтобы сохранить, отправьте форму товара.",
                );
              }}
            >
              Применить выбранное · {accepted.length}
            </button>
            <button
              type="button"
              onClick={() => {
                choose({});
                hide(true);
              }}
            >
              Отклонить
            </button>
          </div>
          <div className="mf-list">
            {rows.map((c) => (
              <label key={key(c)}>
                <input
                  type="checkbox"
                  checked={!!choice[key(c)]}
                  onChange={(e) =>
                    choose({ ...choice, [key(c)]: e.target.checked })
                  }
                />
                <span>{c.label}</span>
                <span>
                  {c.before && <del>{c.before}</del>}
                  {c.key === "photo" ? "Добавить ссылку" : c.after}
                </span>
              </label>
            ))}
          </div>
        </>
      ) : (
        <p>Нет новых однозначных значений для заполнения.</p>
      )}
    </div>
  );
}
export function ManufacturerReview(p: Props) {
  const [result, set] = useState<Result | null>(null),
    [attempt, retry] = useState(0);
  const [override, setOverride] = useState("");
  const sku = (override || p.sku).trim().toUpperCase();
  const valid = /^[A-Z0-9][A-Z0-9._/-]{2,47}$/.test(sku);
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch("/api/admin/products/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sku }),
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const data: Result = await r.json();
        if (!controller.signal.aborted) set(data);
      } catch {
        if (!controller.signal.aborted) set({ matches: [], unavailable: true });
      }
    }, 550);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sku, valid, attempt]);
  return (
    <section className="mf-review">
      <div className="mf-controls">
        <SearchCheck size={21} />
        <strong>Проверка по производителю</strong>
        {valid && (
          <button
            type="button"
            onClick={() => {
              set(null);
              retry(attempt + 1);
            }}
          >
            <RefreshCw size={14} />
            Повторить
          </button>
        )}
      </div>
      <label className="mf-code">
        Заводской артикул
        <input
          value={override}
          placeholder={p.sku || "Если отличается от SKU"}
          onChange={(e) => {
            const next = e.target.value.trim().toUpperCase();
            if ((next || p.sku) !== sku) set(null);
            setOverride(next);
          }}
        />
      </label>
      <p aria-live="polite">
        {!sku
          ? "Введите заводской артикул. Найденные значения можно будет выбрать по отдельности."
          : !valid
            ? "Для поиска нужен артикул от 3 знаков латиницей или цифрами."
            : !result
              ? "Ищем " + sku + " в каталогах…"
              : result.matches.length
                ? "Совпадений · " +
                  result.matches.length +
                  ". Сверьте данные перед применением."
                : result.unavailable
                  ? "Источник недоступен или данные не удалось подтвердить. Можно заполнить товар вручную."
                  : "В подключённых каталогах совпадений не найдено."}
      </p>
      {result?.matches.map((m) => (
        <Proposal key={m.url} p={{ ...p, sku }} m={m} />
      ))}
    </section>
  );
}
