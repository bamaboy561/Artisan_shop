"use client";

import { useSyncExternalStore } from "react";

import type {
  KitchenBaseType,
  KitchenModule,
  KitchenTopType,
} from "@/features/services/kitchen-builder";

// «Мои модели»: настроенный блок кухни (тип, ширина, ящики, направляющие)
// мебельщик сохраняет себе и ставит в следующие проекты одним нажатием.
// Хранится в браузере: на другом устройстве библиотеки не будет.
export type MyBlock = {
  id: string;
  name: string;
  row: "base" | "top";
  item: KitchenModule<KitchenBaseType> | KitchenModule<KitchenTopType>;
};

const KEY = "artisan-my-kitchen-blocks";
const EVENT = "artisan-my-blocks";
// Ключ блока на полке и в каталоге, чтобы не спутать с типом блока.
export const MY_BLOCK_PREFIX = "my:";
const LIMIT = 40;

let cache: MyBlock[] | null = null;

function read(): MyBlock[] {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    cache = Array.isArray(list)
      ? list.filter(
          (block): block is MyBlock =>
            !!block &&
            typeof block.id === "string" &&
            typeof block.name === "string" &&
            (block.row === "base" || block.row === "top") &&
            !!block.item &&
            typeof block.item.type === "string" &&
            Number.isFinite(block.item.width),
        )
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: MyBlock[]) {
  cache = list;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Хранилище недоступно: библиотека живёт до перезагрузки страницы.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    cache = null;
    onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY: MyBlock[] = [];

export function useMyBlocks() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

// Блок без привязки к проекту: работа (операции) остаётся в проекте.
function cleanItem(item: MyBlock["item"]): MyBlock["item"] {
  const { workId: _workId, ...rest } = item;
  void _workId;
  return { ...rest };
}

export function saveMyBlock(
  row: "base" | "top",
  item: MyBlock["item"],
  name: string,
) {
  const block: MyBlock = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: name.trim().slice(0, 60) || `Блок ${item.width}`,
    row,
    item: cleanItem(item),
  };
  write([block, ...read()].slice(0, LIMIT));
  return block;
}

export function removeMyBlock(id: string) {
  write(read().filter((block) => block.id !== id));
}

export function findMyBlock(key: string) {
  if (!key.startsWith(MY_BLOCK_PREFIX)) return null;
  const id = key.slice(MY_BLOCK_PREFIX.length);
  return read().find((block) => block.id === id) ?? null;
}
