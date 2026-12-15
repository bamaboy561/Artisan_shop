import * as THREE from "three";
import type { BazisViewerBox } from "@/components/bazis/bazis-viewer";

// Две пласти с разными отверстиями, наружные торцы, стенки и дно
// каждого глухого паза. Внутренних совпадающих граней нет.
function groovedBoard(b: BazisViewerBox, unit: number) {
  const xyz: number[] = [];
  type Point = THREE.Vector2;
  const rect = (x: number, y: number, w: number, h: number) => [
    new THREE.Vector2(x, y),
    new THREE.Vector2(x + w, y),
    new THREE.Vector2(x + w, y + h),
    new THREE.Vector2(x, y + h),
  ];
  const outer = rect(b.x, b.y, b.sizeX, b.sizeY);
  const emit = (a: Point, z: number) =>
    xyz.push(
      (a.x - b.x - b.sizeX / 2) * unit,
      (a.y - b.y - b.sizeY / 2) * unit,
      (z - b.thickness / 2) * unit,
    );
  const cap = (path: Point[], holes: Point[][], z: number, top: boolean) => {
    const all = path.concat(...holes);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(path, holes)) {
      emit(all[i], z);
      emit(all[top ? j : k], z);
      emit(all[top ? k : j], z);
    }
  };
  const walls = (path: Point[], z0: number, z1: number) =>
    path.forEach((a, i) => {
      const b = path[(i + 1) % path.length];
      emit(a, z0);
      emit(b, z0);
      emit(b, z1);
      emit(a, z0);
      emit(b, z1);
      emit(a, z1);
    });
  walls(outer, 0, b.thickness);
  for (const top of [false, true]) {
    const z = top ? b.thickness : 0;
    const holes = (b.grooves ?? [])
      .filter((g) => g.fromTop === top)
      .map((g) => {
        const loop = rect(g.x, g.y, g.width, g.height);
        const floor = z + (top ? -g.depth : g.depth);
        walls(loop, Math.max(z, floor), Math.min(z, floor));
        cap(loop, [], floor, top);
        return loop;
      });
    cap(outer, holes, z, top);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Контур в БАЗИС задан относительно локального нуля панели. boxMatrix
// помещает в модель центр габаритного прямоугольника, а не центр контура.
export function contourGeometry(box: BazisViewerBox, unit: number) {
  if (box.grooves?.length) return groovedBoard(box, unit);
  const { x, y, sizeX, sizeY, thickness, outline, cutouts } = box;
  if (!outline?.length && !cutouts?.length) return null;
  const loop = outline ?? [
    [x, y],
    [x + sizeX, y],
    [x + sizeX, y + sizeY],
    [x, y + sizeY],
  ];
  const points = (path: number[][]) =>
    path.map(
      ([px, py]) =>
        new THREE.Vector2(
          (px - x - sizeX / 2) * unit,
          (py - y - sizeY / 2) * unit,
        ),
    );
  if (loop.length < 3) return null;
  const shape = new THREE.Shape(points(loop));
  for (const hole of cutouts ?? []) {
    if (hole.length >= 3) shape.holes.push(new THREE.Path(points(hole)));
  }
  const depth = thickness * unit;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  return geometry.translate(0, 0, -depth / 2);
}

// Проецируем восемь углов габарита на оси камеры. У широкого шкафа
// направление взгляда и соотношение сторон окна важнее диагонали.
export function fitDistance(
  size: THREE.Vector3,
  direction: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  padding = 1.21,
) {
  const z = direction.clone().normalize();
  const x = new THREE.Vector3().crossVectors(camera.up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let distance = 0;
  for (let i = 0; i < 8; i++) {
    const point = new THREE.Vector3(
      i & 1 ? 0.5 : -0.5,
      i & 2 ? 0.5 : -0.5,
      i & 4 ? 0.5 : -0.5,
    ).multiply(size);
    const height = Math.max(
      Math.abs(point.dot(x)) / camera.aspect,
      Math.abs(point.dot(y)),
    );
    distance = Math.max(distance, point.dot(z) + (padding * height) / slope);
  }
  return distance;
}
