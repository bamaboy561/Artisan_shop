import type { MotionIssue } from "./motion-check";
export function productionCheck(
  motion: MotionIssue[],
  drilling: string[],
  count: number,
) {
  const conflicts = [
    ...new Set(motion.filter((x) => !x.simultaneous).map((x) => x.text)),
  ];
  const warnings = [
    ...new Set(
      motion.filter((x) => x.simultaneous).map((x) => "Вместе — " + x.text),
    ),
  ];
  const blocked = conflicts.length > 0 || drilling.length > 0;
  const title = blocked
    ? "Проверьте проект перед распилом"
    : warnings.length
      ? "Открывайте по очереди"
      : "Присадка пересчитана";
  const summary = [...drilling, ...conflicts, ...warnings];
  const note = [
    blocked ? "Передача в распил остановлена." : "",
    count ? "Петли и ответные планки пересчитаны." : "",
    warnings.length
      ? "Риск столкновения при одновременном открывании. Проверьте ограничители."
      : "",
    ...summary.slice(0, 4),
    summary.length > 4 ? "Остальные конфликты смотрите в конструкторе." : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { blocked, note, title, summary, count };
}

export function ProductionCheck({
  check,
}: {
  check: ReturnType<typeof productionCheck>;
}) {
  if (!check.note) return null;
  return (
    <details
      open={check.blocked}
      className={
        "rounded-xl border p-3 text-xs leading-5 " +
        (check.blocked
          ? "border-red-200 bg-red-50 text-red-900"
          : check.summary.length
            ? "border-amber-200 bg-amber-50 text-amber-950"
            : "border-green-200 bg-green-50 text-green-900")
      }
    >
      <summary className="cursor-pointer font-semibold">
        {check.title}
        {check.summary.length ? " · " + check.summary.length : ""}
      </summary>
      {check.count > 0 && (
        <p>Чашки петель и ответные планки пересчитаны для изменённых дверей.</p>
      )}
      {check.blocked && (
        <p>
          Передача в распил остановлена. Проверьте размеры, положение полок и
          сторону открывания.
        </p>
      )}
      <ul className="my-1 grid max-h-44 gap-1 overflow-auto">
        {check.summary.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>
      <p>
        «Вместе» означает конфликт только при одновременном открывании.
        Проверьте ограничители. Траектории в 3D приближённые, без ручек и точной
        кинематики механизмов.
      </p>
    </details>
  );
}
