"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { MaterialSearchItem } from "@/features/cutting/material-lines";

export type PreviewDecor = { name: string; image: string };

export function PreviewDecorPicker({
  onPick,
  onClose,
}: {
  onPick: (item: PreviewDecor) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [items, setItems] = useState<MaterialSearchItem[]>([]);
  async function search() {
    setBusy(true);
    setMessage("");
    setItems([]);
    try {
      const result = await fetch(
        "/api/admin/materials?kind=sheet&q=" + encodeURIComponent(query.trim()),
      );
      if (!result.ok) throw new Error();
      const { products, other } = await result.json();
      const matches = other
        ? []
        : products.filter((p: MaterialSearchItem) => p.image);
      setItems(matches);
      if (!matches.length)
        setMessage(
          "Не нашли плит с изображением. Попробуйте другой код или название.",
        );
    } catch {
      setMessage("Каталог недоступен. Проверьте вход в админку.");
    } finally {
      setBusy(false);
    }
  }
  async function apply(item: MaterialSearchItem) {
    if (!item.image) return;
    setBusy(true);
    setMessage("");
    try {
      const { findSwatch } =
        await import("@/features/constructor/furniture-scene");
      if (await findSwatch([item.image]))
        onPick({ name: item.name, image: item.image });
      else
        setMessage(
          "Фото не подходит как образец декора. Выберите другую плиту.",
        );
    } catch {
      setMessage("Не удалось загрузить образец.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 rounded-lg bg-neutral-100 p-3 text-xs">
      <div className="flex justify-between gap-2">
        <strong>Декор для просмотра</strong>
        <button
          disabled={busy}
          type="button"
          aria-label="Закрыть каталог"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>
      <form
        className="mt-2 flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void search();
        }}
      >
        <input
          aria-label="Название или код декора"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Код или название"
          className="min-w-0 flex-1 rounded border bg-white p-2"
        />
        <button
          disabled={busy}
          className="rounded bg-neutral-900 px-2 text-white disabled:opacity-50"
        >
          {busy ? "…" : "Найти"}
        </button>
      </form>
      {message && (
        <p role="status" className="mt-2">
          {message}
        </p>
      )}
      <div className="max-h-56 overflow-auto">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={busy}
            className="mt-1 flex w-full items-center gap-2 rounded p-2 text-left hover:bg-white"
            onClick={() => void apply(item)}
          >
            <span
              className="size-8 shrink-0 rounded bg-cover"
              style={{
                backgroundImage: "url(" + JSON.stringify(item.image) + ")",
              }}
            />
            {item.name}
          </button>
        ))}
      </div>
    </div>
  );
}
