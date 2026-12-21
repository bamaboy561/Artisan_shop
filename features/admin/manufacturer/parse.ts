import labels from "./labels.json";
export type Match = {
  sku: string;
  brand: string;
  url: string;
  photo: string;
  title: string;
  specs: Record<string, string>;
  kind: "sku" | "decor";
  cached?: boolean;
};
export type Result = { matches: Match[]; unavailable?: boolean };
export function clean(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#x20;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#215;/g, "×")
    .replace(/&#8212;/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
const translate: Record<string, string> = labels.translate;
const nuLabels: Record<string, string> = labels.nuLabels;
function localize(v: string) {
  return (translate[v] || v)
    .replace(/(\d)\s*mm\b/gi, "$1 мм")
    .replace(/\bkg\b/g, "кг")
    .replace(/\s*°/g, "°");
}
export function parseFactory(
  brand: string,
  sku: string,
  url: string,
  html: string,
): Match | null {
  const specs: Record<string, string> = {};
  const base = { brand, sku, url, specs, kind: "sku" as const };
  if (brand === "Hettich") {
    const table =
      html.split("Technical details</div>")[1]?.split("</table>")[0] || "";
    const fields = Object.fromEntries(
      [
        ...table.matchAll(/<td class="attrib">([^<]+)<\/td>\s*<td>\s*([^<]+)/g),
      ].map((m) => [clean(m[1]), clean(m[2])]),
    );
    if (fields["Order no."] !== sku) return null;
    for (const [k, label] of Object.entries(labels.fields))
      if (fields[k]) specs[label] = localize(fields[k]);
    if (["61854", "61855"].includes(sku)) delete specs["Нагрузка"];
    const load = specs["Класс нагрузки"]?.match(/\d+ кг/)?.[0];
    if (load && !specs["Нагрузка"]) specs["Нагрузка"] = load;
    const path = html.match(/data-src="(\/medias\/400Wx400H-[^"]+)"/)?.[1];
    return {
      ...base,
      title: clean(html.match(/<title>\s*([^|<]+)/)?.[1] || sku),
      photo: path
        ? "https://shop.hettich.com" + path.replaceAll("&amp;", "&")
        : "",
    };
  }
  if (brand === "Italiana Ferramenta") {
    if (
      !url.endsWith("/" + sku) ||
      !html.includes('class="product-code">' + sku + "<")
    )
      return null;
    const title = clean(
      html.match(/class="product-description">([^<]+)/)?.[1] || "",
    );
    if (title) specs["Обозначение завода"] = title;
    const photo =
      html.match(
        /class="product-image"><img [^>]*?src="(https:\/\/www.italianaferramenta.it\/[^"]+)"/,
      )?.[1] || "";
    return {
      ...base,
      title,
      photo: html.includes('alt="' + sku + '"') ? photo : "",
    };
  }
  if (brand === "Nuomi") {
    const photo =
      html.match(
        /property="og:image" content="(https:\/\/nuomihome.com\/wp-content\/uploads\/[^"]+)"/,
      )?.[1] || "";
    for (const [, table] of html.matchAll(
      /<table\b[^>]*>([\s\S]*?)<\/table>/gi,
    )) {
      const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(
        (m) =>
          Object.fromEntries(
            [
              ...m[1].matchAll(
                /<t[dh] class="column-(\d+)"[^>]*>([\s\S]*?)<\/t[dh]>/g,
              ),
            ].map((v) => [v[1], clean(v[2])]),
          ),
      );
      const heads = rows[0] || {};
      for (const row of rows.slice(1)) {
        if (
          !Object.entries(row).some(
            ([i, v]) => v === sku && (!heads[i] || /item no/i.test(heads[i])),
          )
        )
          continue;
        for (const [i, v] of Object.entries(row)) {
          const h = heads[i] || "",
            label =
              nuLabels[h] ||
              (h.includes("Head Cup Size") ? "Чашка, диаметр × глубина" : "");
          if (label && v && !/^(?:—|-|–)$/.test(v)) specs[label] = localize(v);
        }
        if (Object.keys(specs).length)
          return {
            ...base,
            title: clean(html.match(/<title>([^<]+)/)?.[1] || sku),
            photo,
          };
      }
    }
  }
  return null;
}
