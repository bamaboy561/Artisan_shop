import { materialLineText, type MaterialLine } from "./material-lines";
import type { CuttingQuote } from "./quote";

export function customerReport(input: {
  number?: string | null;
  materials: MaterialLine[];
  quote?: CuttingQuote | null;
  agreed?: number | null;
  dueDate?: string | null;
}) {
  const { materials, quote, agreed, dueDate } = input;
  const money = (n: number) => n.toLocaleString("ru-RU") + " сом";
  const warnings: string[] = [];
  if (!materials.length || materials.some((m) => !m.quantity))
    warnings.push("Проверьте материалы и количество.");
  if (
    !quote?.lines.length ||
    quote.unpricedHoles ||
    quote.lines.some((l) => l.amount == null)
  )
    warnings.push("Не все работы оценены.");
  if (agreed == null) warnings.push("Сумма работ не сохранена.");
  else if (quote && quote.total !== agreed)
    warnings.push("Сохранённая сумма отличается от текущего расчёта.");
  const incomplete = warnings.length > 0;
  if (!dueDate) warnings.push("Назначьте срок готовности.");
  const text = [
    "Artisan · Распил " + (input.number ?? ""),
    "Здравствуйте! Подготовили расчёт по вашей заявке.",
    "",
    "Материалы",
    ...(materials.length
      ? materials.map((m) => "• " + materialLineText(m))
      : ["Список уточняется"]),
    "",
    "Работы",
    ...(quote?.lines.length
      ? quote.lines.map(
          (l) =>
            "• " +
            l.label +
            " · " +
            l.detail +
            " — " +
            (l.amount == null ? "цена уточняется" : money(l.amount)),
        )
      : ["Перечень уточняется"]),
    "",
    "Стоимость работ — " +
      (incomplete || agreed == null ? "уточняется" : money(agreed)),
    "Стоимость материалов и доставки в эту сумму не входит.",
    "Плановая готовность — " +
      (dueDate ? dueDate.split("-").reverse().join(".") : "срок уточняется"),
  ].join("\n");
  return { text, warnings };
}
