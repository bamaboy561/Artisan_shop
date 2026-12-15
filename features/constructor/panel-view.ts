import * as THREE from "three";
import type { BazisViewerBox } from "@/components/bazis/bazis-viewer";

// Контур в БАЗИС задан относительно локального нуля панели. boxMatrix
// помещает в модель центр габаритного прямоугольника, а не центр контура.
export function contourGeometry(box: BazisViewerBox, unit: number) {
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
