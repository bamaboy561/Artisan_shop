import { useState, useRef, useEffect } from "react";
import { buildCabinetModel } from "./cabinet-model";
import { finishes, type calculate } from "./room-cabinet";
type Model = ReturnType<typeof calculate>;

// Orthographic projection with a depth buffer, including browsers without WebGL.
function paint(
  canvas: HTMLCanvasElement,
  { spec, result, setup }: Model,
  yaw: number,
  pitch: number,
  open: number,
  zoom: number,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { inside, outside, body, front } = setup;
  const boxes = buildCabinetModel(spec, body, result, {
    bodyMaterial: inside,
    facadeMaterial: outside,
    facadeThickness: front,
    doorOpen: open,
    fullTravel: true,
  });
  const ratio = Math.min(2, devicePixelRatio || 1);
  const w = (canvas.width = Math.max(
      1,
      Math.round(canvas.clientWidth * ratio),
    )),
    h = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio)));
  const img = ctx.createImageData(w, h),
    zbuf = new Float32Array(w * h).fill(-Infinity);
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    u = Math.cos(pitch),
    v = Math.sin(pitch);
  const solids = boxes.map((b) => {
    const m = b.matrix;
    const points = Array.from({ length: 8 }, (_, k) => {
      const x = b.x + (k & 1 ? b.sizeX : 0),
        y = b.y + (k & 2 ? b.sizeY : 0),
        z = k & 4 ? b.thickness : 0;
      const [X, Y, Z] = [0, 4, 8].map(
        (j) => m[j] * x + m[j + 1] * y + m[j + 2] * z + m[j + 3],
      );
      const d = s * X + c * Z;
      return [c * X - s * Z, v * d - u * Y, u * d + v * Y];
    });
    const color =
      [
        finishes[inside],
        finishes[outside],
        "#baa68e",
        "#fff7bd",
        "#e9f0f0",
        "#939692",
      ][b.tone] || "#747b79";
    return {
      points,
      rgb: [1, 3, 5].map((j) => parseInt(color.slice(j, j + 2), 16)),
    };
  });
  const all = solids.flatMap((b) => b.points);
  const bounds = [0, 1].map((k) => {
    const a = all.map((p) => p[k]);
    return [Math.min(...a), Math.max(...a)];
  });
  const scale =
    zoom *
    0.86 *
    Math.min(...bounds.map(([a, b], k) => (k ? h : w) / Math.max(1, b - a)));
  for (const p of all)
    for (let k = 0; k < 2; k++)
      p[k] =
        (p[k] - (bounds[k][0] + bounds[k][1]) / 2) * scale + (k ? h : w) / 2;
  for (const { points, rgb } of solids) {
    for (const face of [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 5, 7, 3],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
    ]) {
      const poly = face.map((k) => points[k]);
      const [a, b, , d] = poly;
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        ex = d[0] - a[0],
        ey = d[1] - a[1];
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 0.01) continue;
      const dz = (b[2] - a[2]) * scale,
        ez = (d[2] - a[2]) * scale;
      const nx = dy * ez - dz * ey,
        ny = dz * ex - dx * ez;
      const light =
        0.72 +
        (0.32 * Math.sign(det) * (-0.45 * nx - 0.86 * ny + 0.43 * det)) /
          Math.hypot(nx, ny, det);
      const ys = poly.map((p) => p[1]),
        lo = Math.max(0, Math.ceil(Math.min(...ys))),
        hi = Math.min(h, Math.ceil(Math.max(...ys)));
      const du = Math.hypot(ex, ey) / Math.abs(det),
        dv = Math.hypot(dx, dy) / Math.abs(det);
      for (let y = lo; y < hi; y++) {
        let left = w,
          right = 0;
        for (let k = 0; k < 4; k++) {
          const p = poly[k],
            q = poly[(k + 1) % 4];
          if (p[1] > y === q[1] > y) continue;
          const x = p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]);
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
        for (
          let x = Math.max(0, Math.ceil(left));
          x < Math.min(w, right);
          x++
        ) {
          const f = ((x - a[0]) * ey - (y - a[1]) * ex) / det,
            g = (dx * (y - a[1]) - dy * (x - a[0])) / det;
          const depth = a[2] + (dz * f + ez * g) / scale,
            index = y * w + x;
          if (zbuf[index] >= depth) continue;
          zbuf[index] = depth;
          const edge =
            Math.min(f, 1 - f) < du * 0.72 * ratio ||
            Math.min(g, 1 - g) < dv * 0.72 * ratio;
          const shade = light * (edge ? 0.64 : 1) * (0.94 + (0.06 * y) / h);
          for (let k = 0; k < 3; k++) img.data[4 * index + k] = rgb[k] * shade;
          img.data[4 * index + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}
export function Orbit({ model }: { model: Model }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [yaw, turn] = useState(-0.47),
    [pitch, tilt] = useState(0.25),
    [open, set] = useState(0.7),
    [zoom, magnify] = useState(1);
  useEffect(() => {
    const el = ref.current!;
    const draw = () => paint(el, model, yaw, pitch, open, zoom);
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    draw();
    return () => observer.disconnect();
  }, [model, yaw, pitch, open, zoom]);
  return (
    <div className="orbit">
      <canvas
        ref={ref}
        aria-label="Объёмная модель шкафа"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            turn((t) => t - e.movementX * 0.009);
            tilt((t) => Math.max(-1.5, Math.min(1.5, t + e.movementY * 0.008)));
          }
        }}
      />
      <div className="orbitbar">
        <button
          onClick={() => {
            turn(0);
            tilt(0);
            magnify(1);
          }}
        >
          Спереди
        </button>
        <button
          onClick={() => {
            turn(-0.47);
            tilt(0.25);
            magnify(1);
          }}
        >
          Объём
        </button>
        <button onClick={() => magnify(Math.max(0.5, zoom - 0.15))}>−</button>
        <button onClick={() => magnify(Math.min(3, zoom + 0.15))}>+</button>
      </div>
      <div className="slide">
        <button onClick={() => set(0)}>Закрыть</button>
        <input
          aria-label="Открывание"
          type="range"
          min="0"
          max="100"
          value={Math.round(open * 100)}
          onChange={(e) => set(+e.target.value / 100)}
        />
        <button onClick={() => set(1)}>Открыть</button>
      </div>
    </div>
  );
}
