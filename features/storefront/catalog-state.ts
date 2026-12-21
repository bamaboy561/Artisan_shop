import { index, search } from "./smart";
import {
  buildCatalogHref,
  filterCatalogProducts,
  getCatalogFacetOptions,
  getCatalogFilterOptions,
  paginateCatalogProducts,
  parseCatalogSearchParams,
  sanitizeCatalogFilterState,
  sortCatalogProducts,
  type CatalogFilterState,
} from "@/features/catalog/filters";
import type { FeaturedProduct } from "@/features/catalog/types";

export type StorefrontFilterState = Omit<CatalogFilterState, "sort"> & {
  sort: CatalogFilterState["sort"] | "price-asc" | "price-desc";
  thicknesses: string[];
  inStockOnly: boolean;
  facets: string[];
  min: string;
  max: string;
};

function baseState(state: StorefrontFilterState): CatalogFilterState {
  return {
    ...state,
    sort: state.sort.startsWith("price-")
      ? "default"
      : (state.sort as CatalogFilterState["sort"]),
  };
}

export function productThickness(product: FeaturedProduct) {
  const specification = product.specifications.find((spec) =>
    /^(толщина|толщина материала|толщина плиты|толщина панели)(,?\s*мм)?$/i.test(
      spec.key.trim(),
    ),
  );
  const text = specification?.value ?? product.format;
  const match = specification
    ? text.match(/\d+(?:[.,]\d+)?/)
    : text.match(/(?:^|[,;·xх×\s])([\d]+(?:[.,]\d+)?)\s*мм(?:\s|$|[,;])/i);
  if (!match) return "";
  const number = Number(
    (specification ? match[0] : match[1]).replace(",", "."),
  );
  // Sheet dimensions must not become thickness facets.
  return Number.isFinite(number) && number > 0 && number <= 100
    ? String(number)
    : "";
}

export function buildStorefrontHref(
  path: string,
  state: StorefrontFilterState,
) {
  const url = new URL(
    buildCatalogHref(path, baseState(state)),
    "https://artisan.shop.kg",
  );
  if (state.sort.startsWith("price-")) url.searchParams.set("sort", state.sort);
  for (const thickness of new Set(state.thicknesses))
    url.searchParams.append("thickness", thickness);
  for (const key of ["min", "max"] as const)
    if (state[key]) url.searchParams.set(key, state[key]);
  for (const v of state.facets) url.searchParams.append("spec", v);
  if (state.inStockOnly) url.searchParams.set("available", "1");
  return url.pathname + url.search;
}

export function getStorefrontCatalog(
  products: FeaturedProduct[],
  params: Record<string, string | string[] | undefined>,
) {
  const base = sanitizeCatalogFilterState(
    parseCatalogSearchParams(params),
    getCatalogFilterOptions(products),
  );
  const thicknesses = Array.from(
    new Set(products.map(productThickness).filter(Boolean)),
  ).sort((a, b) => Number(a) - Number(b));
  const raw = params.thickness
    ? Array.isArray(params.thickness)
      ? params.thickness
      : [params.thickness]
    : [];
  const sort = Array.isArray(params.sort) ? params.sort[0] : params.sort;
  const available = Array.isArray(params.available)
    ? params.available[0]
    : params.available;

  const priceParam = (v?: string | string[]) =>
    typeof v === "string" && /^\d{1,10}$/.test(v) ? v : "";
  const min = priceParam(params.min),
    max = priceParam(params.max);
  const indexed = search(base.q, products.map(index)).filter(
    ({ x }) =>
      (!min && !max) ||
      (x.price != null &&
        x.price > 0 &&
        (!min || x.price >= Number(min)) &&
        (!max || x.price <= Number(max))),
  );
  const selected = new Set([params.spec ?? []].flat().slice(0, 100));
  const choices = new Map<string, Map<string, number>>();
  const active = new Map<string, Set<string>>();
  for (const { facets } of indexed)
    for (const [k, v] of Object.entries(facets)) {
      if (!v || v === "NaN" || k === "Бренд" || k === "Толщина, мм") continue;
      if (!choices.has(k)) choices.set(k, new Map());
      const values = choices.get(k)!;
      values.set(v, (values.get(v) || 0) + 1);
      if (selected.has(k + "=" + v)) {
        if (!active.has(k)) active.set(k, new Set());
        active.get(k)!.add(v);
      }
    }
  const matches = indexed
    .filter((r) =>
      Array.from(active).every(([k, values]) => values.has(r.facets[k])),
    )
    .map((r) => r.x);
  const state: StorefrontFilterState = {
    min,
    max,
    facets: Array.from(active).flatMap(([k, vs]) =>
      Array.from(vs, (v) => k + "=" + v),
    ),

    ...base,
    sort: sort === "price-asc" || sort === "price-desc" ? sort : base.sort,
    thicknesses: [...new Set(raw)].filter((item) => thicknesses.includes(item)),
    inStockOnly: available === "1",
  };
  const fits = (p: FeaturedProduct) =>
    (!state.inStockOnly || p.inStock) &&
    (!state.thicknesses.length ||
      state.thicknesses.includes(productThickness(p)));
  const constrained = matches.filter(fits);
  const eligible = new Set(
    filterCatalogProducts(indexed.map((r) => r.x).filter(fits), {
      ...baseState(state),
      q: "",
    }),
  );
  for (const vs of choices.values()) vs.clear();
  for (const { x, facets } of indexed) {
    if (!eligible.has(x)) continue;
    const misses = Array.from(active.keys()).filter(
      (k) => !active.get(k)!.has(facets[k]),
    );
    if (misses.length > 1) continue;
    for (const [k, values] of choices) {
      const v = facets[k];
      if (!v || v === "NaN" || (misses.length && misses[0] !== k)) continue;
      values.set(v, (values.get(v) || 0) + 1);
    }
  }
  for (const [key, values] of active)
    for (const v of values)
      if (!choices.get(key)?.has(v)) choices.get(key)!.set(v, 0);
  const smart = Array.from(choices)
    .filter(
      ([k, vs]) =>
        vs.size > 1 || active.has(k) || (k === "Тип товара" && vs.size > 0),
    )
    .map(([name, vs]) => ({
      name,
      values: Array.from(vs, ([label, count]) => ({
        label,
        count,
        value: name + "=" + label,
      })).sort((a, b) =>
        a.label.localeCompare(b.label, "ru", { numeric: true }),
      ),
    }));

  const constrainedOptions = getCatalogFacetOptions(constrained, {
    ...baseState(state),
    q: "",
  });
  const allOptions = getCatalogFilterOptions(products);
  const options = {
    brands: allOptions.brands.map((option) => ({
      ...option,
      count:
        constrainedOptions.brands.find((item) => item.value === option.value)
          ?.count ?? 0,
    })),
    groups: allOptions.groups.map((option) => ({
      ...option,
      count:
        constrainedOptions.groups.find((item) => item.value === option.value)
          ?.count ?? 0,
    })),
  };
  const sorted = sortCatalogProducts(
    filterCatalogProducts(constrained, { ...baseState(state), q: "" }),
    baseState(state).sort,
  );
  if (state.sort.startsWith("price-"))
    sorted.sort((a, b) => {
      if (typeof a.price !== "number")
        return typeof b.price !== "number" ? 0 : 1;
      if (typeof b.price !== "number") return -1;
      return state.sort === "price-asc" ? a.price - b.price : b.price - a.price;
    });
  const pagination = paginateCatalogProducts(sorted, state.page);
  return {
    state: { ...state, page: pagination.currentPage },
    smart,
    options,
    thicknesses,
    pagination,
  };
}
