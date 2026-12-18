import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Render each complete constructor before hydration. Server actions and CSS
// are handled by Next in production, and are not called during initial render.
test("Kitchen, wardrobe and sliding wardrobe initialize their selected module", () => {
  const load = createRequire(import.meta.url);
  const previous = load.extensions[".css"];
  const actions = ["actions", "offer-actions"].map((name) =>
    load.resolve("../app/(public)/konstruktor/" + name + ".ts"),
  );
  const cache = actions.map((id) => load.cache[id]);
  try {
    load.extensions[".css"] = (m) => {
      m.exports = {};
    };
    for (const id of actions)
      load.cache[id] = { exports: {}, loaded: true } as NodeJS.Module;
    const { FurnitureConstructor } = load(
      "../features/constructor/furniture-constructor",
    );
    const { KitchenConstructor } = load(
      "../features/constructor/kitchen-constructor",
    );
    for (const kind of ["wardrobe", "kupe", "kitchen"]) {
      const html = renderToStaticMarkup(
        createElement(
          kind === "kitchen" ? KitchenConstructor : FurnitureConstructor,
          { kind, decors: [], fittingProducts: [] },
        ),
      );
      assert.match(html, /Открыть вс/);
      assert.match(html, /Фурнитура/);
    }
  } finally {
    if (previous) load.extensions[".css"] = previous;
    else delete load.extensions[".css"];
    actions.forEach((id, i) => {
      if (cache[i]) load.cache[id] = cache[i];
      else delete load.cache[id];
    });
  }
});
