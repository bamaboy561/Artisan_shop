// Разбор текста заявки из калькулятора: маршрутный лист в админке и PDF
// для клиента читают детали одинаково.

export type RoutePart = {
  sequence: string;
  title: string;
  size: string;
  quantity: string;
  edge: string;
  orientation: string;
  sheets: string;
};

// Заявка из калькулятора хранит детали текстом: «1. Название — размер ·
// N шт. · кромка · ориентация · листы». Разбираем его в таблицу для цеха.
export function parseRouteMessage(message: string | null | undefined) {
  const lines = (message ?? "").split(/\r?\n/);
  const partsStart = lines.findIndex((line) => line.trim() === "Детали:");

  if (partsStart === -1) {
    return null;
  }

  const commentStart = lines.findIndex(
    (line, index) =>
      index > partsStart && line.trim() === "Комментарий клиента:",
  );
  const partLines = lines
    .slice(partsStart + 1, commentStart === -1 ? undefined : commentStart)
    .filter((line) => line.trim());
  const parts: RoutePart[] = [];

  for (const line of partLines) {
    const match = line.match(/^(\d+)\.\s+(.*?)\s+—\s+(.*)$/);
    const cells = match?.[3].split(" · ").map((cell) => cell.trim());

    if (!match || !cells || cells.length < 2) {
      return null;
    }

    parts.push({
      sequence: match[1],
      title: match[2],
      size: cells[0],
      quantity: cells[1].replace(/\s*шт\.?$/, ""),
      edge: cells[2] ?? "",
      orientation: cells[3] ?? "",
      sheets: cells.slice(4).join(" · "),
    });
  }

  if (parts.length === 0) {
    return null;
  }

  return {
    summary: lines
      .slice(0, partsStart)
      .filter((line) => line.trim())
      .join("\n"),
    parts,
    comment:
      commentStart === -1
        ? ""
        : lines
            .slice(commentStart + 1)
            .join("\n")
            .trim(),
  };
}
