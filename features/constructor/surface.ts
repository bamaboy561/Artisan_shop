import { decorPattern, type DecorPattern } from "./decor-texture";

// Размер образца по умолчанию. Один масштаб для всех деталей одного декора.
export const SWATCH_MM = 700;

// При отсутствии измеренных характеристик берём профиль по названию декора.
// Металлизированная плита и настоящая металлическая фурнитура различаются.
export function surface(
  name: string,
  pattern: DecorPattern = decorPattern(name),
  metal = false,
) {
  const finish = (roughness: number, clearcoat: number, metalness = 0) => ({
    roughness,
    clearcoat,
    clearcoatRoughness: Math.max(0.05, roughness * 0.65),
    metalness,
  });
  if (metal) return finish(0.28, 0, 0.9);
  if (/soft[ -]?touch|софт[ -]?тач|матов|матт|\bmatte?\b|ультрамат|нано[ -]?мат/i.test(name))
    return finish(0.84, 0.025);
  if (/глян|gloss|полирован/i.test(name)) return finish(0.13, 0.8);
  switch (pattern) {
    case "wood": return finish(0.62, 0.14);
    case "stone": return finish(0.78, 0.08);
    case "marble": return finish(0.32, 0.34);
    case "metal": return finish(0.38, 0.22, 0.48);
    case "textile": return finish(0.92, 0);
    default: return finish(0.52, 0.12);
  }
}
