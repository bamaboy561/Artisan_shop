import type { Run } from "../services/kitchen-extras";
import type {
  KitchenPlaced,
  KitchenWall,
} from "@/features/services/kitchen-builder";

// Развёртка каждой стены, начало координат — левый нижний угол.
// Для всех стен один масштаб, включая выступающие за стену блоки.
export function KitchenPlan({
  runs = [],
  walls,
  modules,
  selected,
  onSelect,
  failed,
  onReturn,
  onFloor,
}: {
  runs?: Run[];
  walls: KitchenWall[];
  modules: KitchenPlaced[];
  selected: string | null;
  onSelect: (code: string | null) => void;
  failed: boolean;
  onReturn: () => void;
  onFloor: () => void;
}) {
  const span = Math.max(
    1000,
    ...walls.map((w) => w.length),
    ...modules.map((m) => m.at + m.width),
  );
  const height = Math.max(1000, ...modules.map((m) => m.bottom + m.height));
  const scale = Math.min(680 / span, 400 / height);
  const floor = height * scale + 20;
  const mm = (n: number) =>
    n.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
  return (
    <div className="flex h-full flex-col bg-[#faf8f4] text-[#342d26]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] p-3">
        <strong className="text-sm">Спереди</strong>
        <button type="button" onClick={onFloor} className="rounded-full bg-white px-3 py-2 text-[13px] shadow-sm">Сверху</button>
        <button
          type="button"
          className="rounded-full bg-white px-3 py-2 text-[13px] shadow-sm"
          onClick={onReturn}
        >
          {failed ? "Повторить 3D" : "Вернуться в 3D"}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {failed && (
          <p role="status" className="mb-4 text-[13px]">
            3D недоступно. На плане можно выбирать блоки и менять их размеры.
          </p>
        )}
        {runs.length > 0 && (
          <p className="mb-3 text-xs">Тёмная полоса — GOLA · золотая — LED</p>
        )}
        {walls.map((w, i) => {
          const row = modules.filter((m) => m.wall === i);
          const over = Math.max(
            0,
            ...row.map((m) => m.at + m.width - w.length),
          );
          const end = 20 + w.length * scale;
          return (
            <section key={i} className="mx-auto mb-5 max-w-[800px]">
              <h3 className="flex flex-wrap justify-between gap-1 text-sm font-medium">
                Стена {i + 1} · {mm(w.length)} мм
                {runs
                  .filter(
                    (r) => r.zone === "Цоколь" && r.code === "Стена " + (i + 1),
                  )
                  .map((r, k) => (
                    <rect
                      key={k}
                      x={20 + r.x * scale}
                      y={floor - 5}
                      width={r.length * scale}
                      height={3}
                      fill="#edaa27"
                    />
                  ))}
                {over > 0.5 && (
                  <span className="text-red-700">Лишние {mm(over)} мм</span>
                )}
              </h3>
              <svg
                className="my-2 max-h-[42svh] w-full"
                viewBox={`0 0 720 ${floor + 55}`}
                aria-label={`Вид спереди, стена ${i + 1}`}
              >
                <path
                  d={`M20 10 V${floor} H${end} V10 M20 ${floor + 22} H${end} M20 ${floor + 16} v12 M${end} ${floor + 16} v12`}
                  stroke="#948571"
                  fill="none"
                />
                <text
                  x={(20 + end) / 2}
                  y={floor + 47}
                  textAnchor="middle"
                  fontSize="20"
                >
                  {mm(w.length)} мм
                </text>
                {row.map((m) => {
                  const x = 20 + m.at * scale,
                    y = floor - (m.bottom + m.height) * scale,
                    b = m.width * scale,
                    h = m.height * scale;
                  const active = selected === m.code;
                  const color =
                    m.at + m.width > w.length + 0.5
                      ? "#fde1dc"
                      : m.row === "top"
                        ? "#eae5d9"
                        : "#dcc7ae";
                  const pick = () => onSelect(active ? null : m.code);
                  return (
                    <g
                      key={m.code}
                      role="button"
                      tabIndex={0}
                      aria-label={`${m.code} · ${m.label} · ${mm(m.width)} мм`}
                      aria-pressed={active}
                      className="cursor-pointer"
                      onClick={pick}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick();
                        }
                      }}
                    >
                      <title>
                        {`${m.label} · ${m.width} × ${m.height} × ${m.depth} мм`}
                      </title>
                      <rect
                        x={x + 1}
                        y={y}
                        width={Math.max(1, b - 2)}
                        height={h}
                        rx="3"
                        fill={active ? "#ad4623" : color}
                        stroke={active ? "#843213" : "#948571"}
                      />
                      {runs
                        .filter((r) => r.code === m.code)
                        .map((r, index) => {
                          const gap =
                            r.zone === "L"
                              ? m.spec?.gola?.upper
                              : r.zone === "S"
                                ? m.spec?.gola?.middle
                                : 0;
                          return (
                            <rect
                              key={index}
                              x={x + r.x * scale + 1}
                              y={floor - (m.bottom + r.at + (gap || 0)) * scale}
                              width={Math.max(1, r.length * scale - 2)}
                              height={gap ? Math.max(2, gap * scale) : 3}
                              fill={gap ? "#302d29" : "#edaa27"}
                            >
                              <title>{`${r.zone} · ${r.length} мм`}</title>
                            </rect>
                          );
                        })}
                      {b >= 42 && h >= 40 && (
                        <text
                          x={x + b / 2}
                          y={y + h / 2 - 4}
                          fill={active ? "white" : "#342d26"}
                          fontSize={Math.min(22, b / 3.2)}
                          textAnchor="middle"
                        >
                          {m.code}
                          <tspan x={x + b / 2} dy="1.2em">
                            {mm(m.width)}
                          </tspan>
                        </text>
                      )}
                    </g>
                  );
                })}
                {over > 0.5 && (
                  <path
                    d={`M${end} 0 V${floor}`}
                    stroke="#b63722"
                    strokeDasharray="6 5"
                    strokeWidth="3"
                  />
                )}
              </svg>
              <p className="mb-2 text-xs">Ширина × высота × глубина, мм</p>
              <div className="flex flex-wrap gap-1.5">
                {row.map((m) => (
                  <button
                    key={m.code}
                    type="button"
                    aria-pressed={selected === m.code}
                    onClick={() =>
                      onSelect(selected === m.code ? null : m.code)
                    }
                    className="rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-[12px] aria-pressed:border-[var(--accent)]"
                  >
                    <b>{m.code}</b> · {m.width} × {m.height} × {m.depth}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
