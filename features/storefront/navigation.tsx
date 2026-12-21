"use client";
/* eslint-disable @next/next/no-html-link-for-pages */
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  ListPlus,
  MapPin,
  Menu,
  X,
  LayoutGrid,
  Scissors,
  MessageCircle,
  Boxes,
} from "lucide-react";

import { useRouter } from "next/navigation";
import {
  useCart,
  MAX_CART_ITEM_QUANTITY,
} from "@/components/providers/cart-provider";
import {
  companyBranches,
  companyContacts,
  primaryNavigation,
} from "@/lib/site-config";
import { formatPrice as priceLabel } from "@/lib/commerce";
const live = "";
type Row = {
  slug: string;
  name: string;
  sku: string;
  price: number;
  limit: number;
  image: string;
};
export const tasks = [
  "Выбрать фасады",
  "Собрать корпус",
  "Подобрать фурнитуру",
  "Выбрать столешницу",
  "Организовать хранение",
];
export const descriptions = [
  "МДФ для дверец и ящиков",
  "ЛДСП для стенок и полок",
  "Петли, крепления и механизмы",
  "Компактные плиты HPL",
  "Корзины и выдвижные системы",
];
export function StoreLinks() {
  return (
    <>
      <a href={live + "/calculator"}>
        <Scissors />
        Рассчитать распил <ArrowUpRight />
      </a>
      <a href={live + "/konstruktor"}>
        <Boxes />
        Конструктор мебели <ArrowUpRight />
      </a>
      <a href={companyContacts.whatsapp}>
        <MessageCircle />
        Спросить в WhatsApp <ArrowUpRight />
      </a>
    </>
  );
}

export function Navigation({
  categories,
}: {
  categories: { slug: string; name: string }[];
}) {
  const { items, addItems } = useCart();
  const bag = Object.fromEntries(items.map((x) => [x.productSlug, x.quantity]));
  const router = useRouter();
  const [products, load] = useState<Row[]>([]),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  async function order() {
    wait(true);
    say("");
    try {
      const ok = await addItems(
        rows.map((x) => ({
          productSlug: x.slug,
          quantity: qty.get(x.slug)!,
          unitPrice: x.price,
        })),
      );
      if (!ok) {
        say("Изменились цены или наличие. Откройте список заново.");
        return;
      }
      edit("");
      dialog.current?.close();
      router.push("/cart");
    } catch {
      say("Не удалось обновить корзину. Повторите попытку.");
    } finally {
      wait(false);
    }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const [panel, set] = useState(""),
    [text, edit] = useState("");
  function open(name: string) {
    if (busy) return;
    set(name);
    say("");
    if (name === "Заказ по артикулам") {
      wait(true);
      load([]);
      fetch("/api/catalog/sku-list", { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then(load)
        .catch(() =>
          say("Не удалось загрузить каталог. Откройте список заново."),
        )
        .finally(() => wait(false));
    }
    if (!dialog.current?.open) dialog.current?.showModal();
    dialog.current?.scrollTo(0, 0);
  }
  const qty = new Map<string, number>(),
    errors: string[] = [];
  for (const line of (products.length ? text : "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const raw = line.trim(),
      exact = products.find((p) => p.sku.toLowerCase() === raw.toLowerCase());
    const pair = raw.match(/^(.+?)[\s;,]+(\d+)$/);
    const code = exact?.sku || pair?.[1] || raw,
      n = exact ? "1" : pair?.[2] || "1";
    const x =
      exact || products.find((p) => p.sku.toLowerCase() === code.toLowerCase());
    if (!x) {
      errors.push(code + " — артикул не найден");
      continue;
    }
    if (!Number.isSafeInteger(Number(n)) || !/^[1-9]\d*$/.test(n)) {
      errors.push(code + " — укажите целое количество от 1");
      continue;
    }
    qty.set(x.slug, (qty.get(x.slug) || 0) + Number(n));
  }
  const rows = products.filter((p) => qty.has(p.slug));

  for (const x of rows) {
    const next = (bag[x.slug] || 0) + qty.get(x.slug)!;
    if (next > Math.min(MAX_CART_ITEM_QUANTITY, x.limit))
      errors.push(
        x.sku +
          " — можно добавить ещё " +
          Math.max(
            0,
            Math.min(MAX_CART_ITEM_QUANTITY, x.limit) - (bag[x.slug] || 0),
          ) +
          " " +
          "ед.",
      );
  }
  return (
    <>
      <div className="links">
        <div className="wrap row">
          <button className="all" onClick={() => open("Каталог")}>
            <Menu />
            Меню
          </button>
          {categories.slice(0, 5).map((c) => (
            <a key={c.slug} href={"/catalog/" + c.slug}>
              {c.name}
            </a>
          ))}
          <button className="bulk" onClick={() => open("Заказ по артикулам")}>
            <ListPlus />
            Заказ по артикулам
          </button>
          <button onClick={() => open("Магазины")}>
            <MapPin />
            Магазины
          </button>
        </div>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="panel-name"
        onClick={(e) => {
          if (
            e.target === e.currentTarget ||
            (e.target as Element).closest("a")
          )
            dialog.current?.close();
        }}
      >
        <div className="sheet">
          <div className="row sheetTop">
            <h2 id="panel-name">{panel}</h2>
            <button
              aria-label="Закрыть"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          {panel === "Каталог" ? (
            <>
              <a className="cta" href="/catalog">
                <LayoutGrid />
                Весь каталог
              </a>
              {categories.map((c) => (
                <a key={c.slug} className="choice" href={"/catalog/" + c.slug}>
                  {c.name}
                  <ChevronRight />
                </a>
              ))}
              {primaryNavigation
                .filter(
                  (x) =>
                    !["/catalog", "/calculator", "/konstruktor"].includes(
                      x.href,
                    ),
                )
                .map((x) => (
                  <a key={x.href} href={x.href}>
                    {x.label}
                  </a>
                ))}
              <h3>Мебельщику</h3>
              <button onClick={() => open("Заказ по артикулам")}>
                <ListPlus />
                Заказ по артикулам
              </button>
              <StoreLinks />
              <button onClick={() => open("Магазины")}>
                <MapPin />
                Магазины и самовывоз
              </button>
            </>
          ) : panel === "Магазины" ? (
            <>
              {companyBranches.map((b) => (
                <section key={b.slug}>
                  <h3>{b.name}</h3>
                  <p>
                    {b.address}
                    <br />
                    {b.hours}
                  </p>
                  <small>{b.services.join(" · ")}</small>
                  <a href={b.mapUrl}>
                    Открыть в 2ГИС <ArrowUpRight />
                  </a>
                </section>
              ))}
              <a className="cta" href={"tel:" + companyContacts.phoneTel}>
                {companyContacts.phone}
              </a>
            </>
          ) : (
            <>
              <p>
                Вставьте из Excel две колонки или введите по одной позиции в
                строке. Без количества добавится одна единица.
              </p>
              <label>
                Артикул и количество
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={text}
                  disabled={busy}
                  onChange={(e) => {
                    say("");
                    edit(e.target.value);
                  }}
                  placeholder={"3027D 2\n9073663 8"}
                />
              </label>
              <button
                className="example"
                onClick={() => edit(text ? "" : "3027D 2\n9073663 8")}
              >
                {text ? "Очистить" : "Вставить пример"}
              </button>
              {rows.map((x) => (
                <div className="choice" key={x.slug}>
                  <img src={x.image} alt="" />
                  <span>
                    {x.name}
                    <small>
                      {x.sku} · {qty.get(x.slug)} × {priceLabel(x.price)}
                    </small>
                  </span>
                </div>
              ))}
              <div className="errors" role="status">
                {errors.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
              <button
                disabled={busy || !rows.length || !!errors.length}
                className="cta"
                onClick={order}
              >
                В корзину{" "}
                {rows.length && !errors.length
                  ? " · " +
                    priceLabel(
                      rows.reduce(
                        (sum, x) => sum + qty.get(x.slug)! * x.price,
                        0,
                      ),
                    )
                  : ""}
              </button>
              <p>
                <small>
                  {busy
                    ? "Проверяем данные…"
                    : message || "Перед добавлением проверим цену и остаток."}
                </small>
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
