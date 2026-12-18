"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";

import {
  CABINET_KINDS,
  type CabinetKind,
} from "@/features/services/cabinet-builder";
import { cn } from "@/lib/utils";
import type {
  ConstructorDecor,
  ConstructorFittingProduct,
} from "@/lib/server/constructor-decors";

import { saveConstructorProjectAction } from "@/app/(public)/konstruktor/actions";

import { BlockIcon } from "./kitchen-blocks";
import type { ConstructorProjectPayload } from "./project-data";
import {
  clearPendingProject,
  ProjectProvider,
  readPendingProject,
  type ProjectState,
} from "./project-save";

// Кухня и шкаф — разные конструкторы: грузим только тот, что открыт.
const loading = () => (
  <div className="h-[44svh] min-h-[300px] animate-pulse rounded-[20px] bg-[var(--surface-strong)] lg:h-[clamp(520px,calc(100svh-280px),820px)]" />
);
const FurnitureConstructor = dynamic(
  () => import("./furniture-constructor").then((m) => m.FurnitureConstructor),
  { ssr: false, loading },
);
const KitchenConstructor = dynamic(
  () => import("./kitchen-constructor").then((m) => m.KitchenConstructor),
  { ssr: false, loading },
);

type Product = "kitchen" | "wardrobe";

// Что собираем — первое, что выбирает человек: кухня или шкаф. Купе —
// выбор дверей внутри шкафа; тумбы и навесные собираются блоками кухни.
const PRODUCTS: Array<{ id: Product; label: string }> = [
  { id: "kitchen", label: "Кухня" },
  { id: "wardrobe", label: CABINET_KINDS.wardrobe.label },
];

// Старые ссылки: /konstruktor#kupe — шкаф-купе, #base и #wall — кухня.
function fromHash(hash: string): { product: Product; kind: CabinetKind } {
  if (hash === "kitchen" || hash === "base" || hash === "wall") {
    return { product: "kitchen", kind: "wardrobe" };
  }
  return { product: "wardrobe", kind: hash === "kupe" ? "kupe" : "wardrobe" };
}

function ProductIcon({ id }: { id: Product }) {
  const icon =
    id === "kitchen"
      ? { row: "base" as const, type: "sink" }
      : { row: "base" as const, type: "tallPantry" };
  return <BlockIcon row={icon.row} type={icon.type} className="size-6" />;
}

// Проект из «Моих проектов», открытый по ссылке /konstruktor?project=….
export type OpenedProject = {
  id: string;
  name: string;
  data: ConstructorProjectPayload;
};

// Один конструктор: выбор изделия сверху, дальше шаги справа и 3D слева.
export function ConstructorTabs({
  title,
  project,
  signedIn = false,
  savePending = false,
  offersEnabled = false,
  ...props
}: {
  title?: ReactNode;
  decors: ConstructorDecor[];
  fittingProducts: ConstructorFittingProduct[];
  project?: OpenedProject | null;
  signedIn?: boolean;
  // Вернулись после входа: сохранить проект, отложенный в браузере.
  savePending?: boolean;
  // Предложение клиенту мебельщика включено в админке.
  offersEnabled?: boolean;
}) {
  const [opened, setOpened] = useState<OpenedProject | null>(project ?? null);
  const [product, setProduct] = useState<Product>(
    project?.data.product ?? "wardrobe",
  );
  // Распашной шкаф или купе: помним, пока человек ходит между вкладками.
  const [kind, setKind] = useState<CabinetKind>(
    project?.data.product === "wardrobe" ? project.data.spec.kind : "wardrobe",
  );
  // Переход по ссылке с другим #… собирает шкаф заново.
  const [linkVisit, setLinkVisit] = useState(0);
  // Сохранённый проект относится к своему изделию: кухню не пишем поверх
  // шкафа.
  const [saved, setSaved] = useState<{
    id: string | null;
    name: string;
    product: Product | null;
  }>({
    id: project?.id ?? null,
    name: project?.name ?? "",
    product: project?.data.product ?? null,
  });
  useEffect(() => {
    const read = () => {
      const next = fromHash(window.location.hash.slice(1));
      setOpened(null);
      setProduct(next.product);
      setKind(next.kind);
      setLinkVisit((current) => current + 1);
    };
    // Открытый проект важнее #… в адресе.
    if (!project) read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [project]);
  // После входа: проект, который ждал в браузере, сохраняем в кабинет и
  // открываем его.
  const pendingHandled = useRef(false);
  useEffect(() => {
    if (!savePending || pendingHandled.current) return;
    pendingHandled.current = true;
    const pending = readPendingProject();
    if (!pending) return;
    // Копию в браузере стираем только после того, как кабинет её принял:
    // не сохранилось — обновите страницу, попробуем ещё раз.
    const restore = (id: string | null) => {
      if (id) clearPendingProject();
      setOpened({ id: id ?? "", name: pending.name, data: pending.payload });
      setProduct(pending.payload.product);
      if (pending.payload.product === "wardrobe") {
        setKind(pending.payload.spec.kind);
      }
      setSaved({ id, name: pending.name, product: pending.payload.product });
      setLinkVisit((current) => current + 1);
      window.history.replaceState(
        null,
        "",
        id
          ? `/konstruktor?project=${id}`
          : signedIn
            ? "/konstruktor?save=1"
            : "/konstruktor",
      );
    };
    if (!signedIn) {
      restore(null);
      return;
    }
    saveConstructorProjectAction({
      name: pending.name,
      summary: pending.summary,
      payload: pending.payload,
    })
      .then((result) => restore(result.ok ? result.id : null))
      .catch(() => restore(null));
  }, [savePending, signedIn]);
  const choose = (next: Product) => {
    setProduct(next);
    window.history.replaceState(
      null,
      "",
      `${window.location.search}#${next === "wardrobe" && kind === "kupe" ? "kupe" : next}`,
    );
  };
  const projectState = useMemo<ProjectState>(
    () => ({
      signedIn,
      offersEnabled,
      id: saved.product === product ? saved.id : null,
      name: saved.product === product ? saved.name : "",
      onSaved: (next) => {
        setSaved({ id: next.id, name: next.name, product });
        // Вернутся на эту вкладку — откроется сохранённое, под тем же id.
        setOpened({ id: next.id, name: next.name, data: next.payload });
        window.history.replaceState(
          null,
          "",
          `/konstruktor?project=${next.id}${window.location.hash}`,
        );
      },
    }),
    [signedIn, offersEnabled, saved, product],
  );
  // Проект открываем только в его вкладке: другая вкладка — с начала.
  const initial = opened?.data.product === product ? opened.data : null;

  return (
    <ProjectProvider value={projectState}>
      <div className="grid gap-4 sm:gap-5">
        <div className="grid gap-3 lg:flex lg:items-center lg:justify-between lg:gap-6">
          {title}
          <a
            href="/konstruktor/room"
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--line)] px-4 text-sm font-medium hover:underline"
          >
            Планировка комнаты ↗
          </a>
          <div
            role="tablist"
            aria-label="Что собираем"
            className="-mx-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0"
          >
            {PRODUCTS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={product === item.id}
                onClick={() => choose(item.id)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border pr-4 pl-2.5 text-[14px] font-medium transition-colors",
                  product === item.id
                    ? "border-[var(--foreground)] bg-[var(--foreground)] text-[var(--surface)] [&_svg]:text-[var(--surface)]"
                    : "border-[color:var(--line)] bg-[var(--surface-strong)] text-[var(--foreground)] hover:border-[var(--foreground)]",
                )}
              >
                <ProductIcon id={item.id} />
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {product === "kitchen" ? (
          <KitchenConstructor
            key={`kitchen-${linkVisit}`}
            {...props}
            initial={initial?.product === "kitchen" ? initial : null}
          />
        ) : (
          <FurnitureConstructor
            key={linkVisit}
            {...props}
            initial={initial?.product === "wardrobe" ? initial : null}
            kind={kind}
            onKindChange={(next) => {
              setKind(next);
              window.history.replaceState(null, "", `#${next}`);
            }}
          />
        )}
      </div>
    </ProjectProvider>
  );
}
