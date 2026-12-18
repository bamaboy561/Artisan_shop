import { useState, useRef, useEffect } from "react";
import {
  stock,
  status,
  roles,
  eligible,
  resolveSample,
  previewServer,
  type Role,
  type Board,
  fallback,
} from "./room-stock";
import { calculate, type Setup } from "./room-cabinet";
import type { Item } from "./room-layout";
const money = (v: number) =>
  v.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " сом";
function Sample({ b }: { b: Board }) {
  const [error, fail] = useState(false);
  const [url, update] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    resolveSample(b).then((v) => {
      if (alive) update(v);
    });
    return () => {
      alive = false;
    };
  }, [b]);
  const src = (!error && url) || fallback.get(b.slug)?.src;
  if (!src && url === undefined) return <span>Загрузка…</span>;
  return src && (b.imageUrls.length > 0 || fallback.has(b.slug)) ? (
    <span
      className="boardSample"
      style={{ backgroundImage: "url(" + src + ")" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={src} onError={() => fail(true)} />
    </span>
  ) : (
    <span>Без образца</span>
  );
}
export function StockPanel({
  model,
  set,
  items,
}: {
  model: ReturnType<typeof calculate>;
  set: (v: Partial<Setup>) => void;
  items: Item[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, show] = useState(false);
  const [role, target] = useState<Role>("outside"),
    [query, search] = useState(""),
    [brand, filter] = useState(""),
    [mm, size] = useState(""),
    [page, turn] = useState(0),
    [busy, working] = useState(false);
  if (!stock.size) return null;
  const all = Array.from(stock.values()).filter((b) => eligible(b, role)),
    list = all.filter(
      (b) =>
        (!brand || b.brand === brand) &&
        (!mm || String(b.thickness) === mm) &&
        (b.label + " " + b.slug + " " + b.category)
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    );
  const total = items.map(calculate).flatMap((m) => m.costs);
  const missing = total.filter((v) => v.amount === null).length;
  function choose(b?: Board) {
    const links = { ...model.setup.links, [role]: b?.slug };
    set({
      links,
      ...(role === "inside" && b
        ? { body: b.thickness }
        : role === "outside" && b
          ? { front: b.thickness }
          : {}),
    });
  }
  return (
    <div className="stock">
      <strong>Каталог Artisan · {stock.size}</strong>
      <small>
        {status.failed
          ? "Сохранённые данные · нет связи"
          : status.syncing
            ? "Обновление…"
            : status.updated
              ? "Обновлено " + new Date(status.updated).toLocaleString("ru-RU")
              : "Снимок каталога"}
      </small>
      {(Object.keys(roles) as Role[])
        .filter(
          (k) =>
            model.spec.kind === "base" || k === "inside" || k === "outside",
        )
        .map((k) => {
          const slug = model.setup.links?.[k],
            b = slug ? stock.get(slug) : undefined;
          return (
            <button
              key={k}
              onClick={() => {
                show(true);
                target(k);
                turn(0);
                search("");
                filter("");
                size("");
                dialog.current?.showModal();
              }}
            >
              {b && <Sample key={b.slug + status.updated} b={b} />}
              <span>
                {roles[k]} · {b ? b.thickness + " мм" : "Выбрать"}
                <br />
                {b?.label ?? (slug ? "Снят с каталога" : "")}
                {b && <small>{money(b.pricePerSqM)}/м²</small>}
              </span>
            </button>
          );
        })}
      <small>
        Плиты модуля по площади ·{" "}
        {money(model.costs.reduce((s, v) => s + (v.amount ?? 0), 0))}
      </small>
      <strong>
        Предварительно по комнате ·{" "}
        {money(total.reduce((s, v) => s + (v.amount ?? 0), 0))}
      </strong>
      <small>
        {missing ? "Без цены по " + missing + " группам. " : ""}Без ХДФ,
        отходов, фурнитуры и работ. Фартук высотой 600 мм.
      </small>
      <dialog onClose={() => show(false)} ref={dialog} className="stockDialog">
        <div className="tools3">
          <strong>
            {roles[role]} · {list.length} поз.
          </strong>
          <button onClick={() => dialog.current?.close()}>Закрыть ×</button>
        </div>
        <input
          type="search"
          placeholder="Поиск по названию или артикулу"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            turn(0);
          }}
        />
        <div className="group">
          <select
            aria-label="Бренд"
            value={brand}
            onChange={(e) => {
              filter(e.target.value);
              turn(0);
            }}
          >
            <option value="">Все бренды</option>
            {[...new Set(all.map((b) => b.brand))]
              .filter(Boolean)
              .sort()
              .map((v) => (
                <option key={v}>{v}</option>
              ))}
          </select>
          <select
            aria-label="Толщина"
            value={mm}
            onChange={(e) => {
              size(e.target.value);
              turn(0);
            }}
          >
            <option value="">Все толщины</option>
            {[...new Set(all.map((b) => b.thickness))].map((v) => (
              <option key={v} value={v}>
                {v} мм
              </option>
            ))}
          </select>
        </div>
        <div className="stockGrid">
          {visible &&
            list.slice(page * 8, page * 8 + 8).map((b) => (
              <button
                key={b.slug + status.updated}
                onClick={(e) => {
                  choose(b);
                  e.currentTarget.closest("dialog")?.close();
                }}
              >
                <Sample key={b.slug + status.updated} b={b} />
                <span>
                  {b.label}
                  <small>
                    {b.category} · {b.thickness} мм · {money(b.pricePerSqM)}/м²
                  </small>
                </span>
              </button>
            ))}
        </div>
        <div className="tools3">
          <button disabled={!page} onClick={() => turn(page - 1)}>
            ←
          </button>
          {page + 1} / {Math.max(1, Math.ceil(list.length / 8))}
          <button
            disabled={(page + 1) * 8 >= list.length}
            onClick={() => turn(page + 1)}
          >
            →
          </button>
          <button
            onClick={(e) => {
              choose();
              e.currentTarget.closest("dialog")?.close();
            }}
          >
            Снять декор
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              working(true);
              try {
                await refresh(true);
              } finally {
                working(false);
              }
            }}
          >
            {busy ? "Загрузка…" : "Обновить"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
import { apply } from "./room-stock";
export async function refresh(force = false) {
  const before = JSON.stringify(status);
  try {
    const r = await fetch(
      (previewServer() ? "/catalog" : "/api/constructor/room-decors") +
        (force ? "?refresh=1" : ""),
      {
        cache: "no-store",
      },
    );
    apply(await r.json());
  } catch {
    status.failed = true;
  }
  if (before !== JSON.stringify(status))
    window.dispatchEvent(new Event("artisan-stock"));
}
