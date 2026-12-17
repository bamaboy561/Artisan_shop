import assert from "node:assert/strict";
import test from "node:test";

import {
  draftFor,
  KITCHEN_DRAFT_KEY,
  readKitchenDraft,
  writeKitchenDraft,
} from "@/features/constructor/kitchen-draft";
import { isPartOfProject } from "@/features/constructor/project-data";
import {
  KITCHEN_DEFAULTS,
  kitchenPreset,
} from "@/features/services/kitchen-builder";

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    data,
  };
}

const corner = {
  ...KITCHEN_DEFAULTS,
  layout: "corner",
  walls: kitchenPreset("corner"),
};

test("угловая кухня гостя возвращается из черновика, а не прямая", () => {
  const store = memoryStore();
  assert.ok(
    writeKitchenDraft(
      {
        spec: corner as typeof KITCHEN_DEFAULTS,
        bodyId: "body",
        facadeId: "facade",
        view: 4,
        projectId: null,
        tabKey: "tab-abc12345",
      },
      store,
    ),
  );
  const draft = draftFor(readKitchenDraft(store), null);
  assert.ok(draft);
  assert.equal(draft.spec.layout, "corner");
  assert.equal(draft.spec.walls.length, kitchenPreset("corner").length);
  assert.equal(draft.view, 4);
  assert.equal(draft.tabKey, "tab-abc12345");
  // Черновик гостя не открывается поверх проекта из кабинета.
  assert.equal(draftFor(draft, "project-1"), null);
});

test("испорченный черновик не ломает конструктор", () => {
  const store = memoryStore();
  store.setItem(KITCHEN_DRAFT_KEY, "{oops");
  assert.equal(readKitchenDraft(store), null);
  store.setItem(KITCHEN_DRAFT_KEY, JSON.stringify({ spec: { walls: 1 } }));
  assert.equal(readKitchenDraft(store), null);
  store.setItem(
    KITCHEN_DRAFT_KEY,
    JSON.stringify({
      spec: corner,
      bodyId: "b",
      facadeId: "f",
      tabKey: "bad key!",
    }),
  );
  const draft = readKitchenDraft(store);
  assert.ok(draft);
  assert.equal(draft.tabKey, null);
  assert.equal(draft.view, 0);
});

test("вся кухня заменяет свои блоки, чужие проекты не трогает", () => {
  assert.ok(isPartOfProject("tab-abc12345", "tab-abc12345"));
  assert.ok(isPartOfProject("tab-abc12345-1x9z", "tab-abc12345"));
  assert.ok(!isPartOfProject("tab-abc123456", "tab-abc12345"));
  assert.ok(!isPartOfProject("tab-other-1x9z", "tab-abc12345"));
});
