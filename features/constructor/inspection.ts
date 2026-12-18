import {hingeFrame} from "../services/motion-profiles";
import {railParts} from "./fitting-envelope";
import * as THREE from "three";
import type { BazisViewerBox } from "@/components/bazis/bazis-viewer";

export type InspectionBox = BazisViewerBox & {
  lengthAlongX?: boolean;
  motionKey?: string;
  fittingOwner?:number;
  projection?:'handle'|'hinge'|'runner';
  importedHinge?: import("@/features/bazis/preview-motion").DoorMotion;
  hinge?: { sku?:string; name: string; right: boolean; degrees?:number; angle: number };
  // Полку или перегородку можно тянуть пальцем: axis — ось детали, вдоль
  // которой она двигается (y — высота, x — вдоль ширины корпуса).
  handle?: { kind: "shelf" | "partition"; index: number; axis: "x" | "y" };
  runner?: { system?:import("../services/hardware-systems").DrawerSystemId;
    name: string; right: boolean; out: number; length: number;
    recess?: number; line: number;
  };
};

type Point = [number, number, number];

// Визуальные элементы не попадают в спецификацию, расчёт габаритов и
// выбор мышью. Один буфер на каждый вид геометрии для всей сборки.
function batch(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const group = new THREE.Group();
  let mesh: THREE.InstancedMesh | undefined;
  let count = 0;
  return {
    group,
    add(matrix: THREE.Matrix4, color: number) {
      if (!mesh || count === mesh.instanceMatrix.count) {
        const larger = new THREE.InstancedMesh(geometry, material, Math.max(64, count * 2));
        larger.frustumCulled = false;
        if (mesh) {
          larger.instanceMatrix.array.set(mesh.instanceMatrix.array);
          larger.setColorAt(0, new THREE.Color());
          if (mesh.instanceColor) larger.instanceColor!.array.set(mesh.instanceColor.array);
          group.remove(mesh);
          mesh.dispose();
        }
        mesh = larger;
        group.add(mesh);
      }
      mesh.setMatrixAt(count, matrix);
      mesh.setColorAt(count++, new THREE.Color(color));
    },
    flush() {
      if (mesh) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      count = 0;
    },
    dispose() {
      mesh?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

const silver = 0xc4cbd0, steel = 0x606976, graphite = 0x303944;
const unitY = new THREE.Vector3(0, 1, 0);

export function inspectionLayer() {
  const root = new THREE.Group();
  root.scale.setScalar(0.001);
  const metal = () => new THREE.MeshStandardMaterial({ metalness: 0.68, roughness: 0.32 });
  const rails = batch(new THREE.BoxGeometry(), metal());
  const cups = batch(new THREE.CylinderGeometry(0.5, 0.5, 1, 24), metal());
  const bores = batch(new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
    new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false, transparent: true }));
  bores.group.renderOrder = 8;
  const batches = [rails, cups, bores];
  root.add(...batches.map((entry) => entry.group));
  const targets = new Map<"hinge" | "runner", THREE.Vector3>();

  function update(boxes: InspectionBox[], hardware: boolean, drilling: boolean) {
    targets.clear();
    let mostOpen = -1;
    for (const box of boxes) {
      const { hinge, runner, matrix: m } = box;
      if (!drilling && !(hardware && (box.importedHinge || hinge || runner))) continue;
      const base = new THREE.Matrix4().set(
        m[0],m[1],m[2],m[3], m[4],m[5],m[6],m[7], m[8],m[9],m[10],m[11], 0,0,0,1,
      );
      const at = (point: Point) => new THREE.Vector3(...point).applyMatrix4(base);
      const scale = (size: Point) => new THREE.Vector3(...size);
      const bar = (point: Point, size: Point, color: number, frame = base) => {
        rails.add(frame.clone().multiply(new THREE.Matrix4().makeTranslation(...point))
          .scale(scale(size)), color);
      };
      const cylinder = (point: Point, dir: Point, diameter: number, length: number, color: number, target = cups) => {
        const rotation = new THREE.Quaternion().setFromUnitVectors(unitY, new THREE.Vector3(...dir).normalize());
        target.add(base.clone().multiply(new THREE.Matrix4().compose(
          new THREE.Vector3(...point), rotation, scale([diameter, length, diameter]),
        )), color);
      };
      for (const h of box.info?.drillHoles ?? []) {
        const { x, y, z, dx, dy, dz } = h;
        if (drilling) {
          const d = Math.max(1, h.depth);
          cylinder([x + dx*d/2, y + dy*d/2, z + dz*d/2], [dx,dy,dz],
            Math.max(7, h.diameter), d, h.diameter >= 30 ? 0xa42eda :
              h.kind === "edge" ? 0xf76a13 : 0x007abf, bores);
        }
        if (
          hardware &&
          box.importedHinge &&
          h.fitting &&
          box.importedHinge.cups.includes(h)
        ) {
          const dir = box.importedHinge.direction;
          const center = at([x, y, z - dir * 6]);
          if (!targets.has("hinge"))
            targets.set("hinge", center.clone().multiplyScalar(0.001));
          cylinder([x, y, z + dir * 4], [0, 0, 1], h.diameter, 12, silver);
          bar([x, y, z - dir * 1.5], [18, 58, 3], silver);
          cylinder([x, y, z - dir * 3], [0, 0, 1], h.diameter - 5, 2, graphite);
          for (const pin of box.info?.drillHoles ?? []) {
            if (pin.fitting?.id === h.fitting.id && pin.diameter < 10)
              cylinder([pin.x, pin.y, pin.z - dir * 3], [0, 0, 1], 6, 2, steel);
          }
          const mount = box.importedHinge.mounts.get(h.fitting.id);
          if (mount) {
            const anchor = new THREE.Vector3(...mount);
            const fixed = new THREE.Matrix4().makeTranslation(
              ...(mount as Point),
            );
            bar([0, 0, 0], [5, 48, 18], silver, fixed);
            const delta = anchor.clone().sub(center);
            const q = new THREE.Quaternion().setFromUnitVectors(
              unitY,
              delta.clone().normalize(),
            );
            rails.add(
              new THREE.Matrix4().compose(
                center.lerp(anchor, 0.5),
                q,
                scale([12, delta.length(), 10]),
              ),
              silver,
            );
          }
          continue;
        }
        if (!hardware || !hinge || h.kind !== "face" || h.diameter < 30) continue;
        if (!targets.has("hinge")) targets.set("hinge", at([x,y,z]).multiplyScalar(0.001));
        // Чашка с фасадом, планка на неподвижной боковине, плечо между ними.
        const side = hinge.right ? -1 : 1;
        const u = hingeFrame(hinge.sku,hinge.right,-hinge.angle,box.thickness);
        const fixed = base.clone().multiply(new THREE.Matrix4().set(u[0],0,u[2],u[3],0,1,0,0,u[8],0,u[10],u[11],0,0,0,1));
        const plate = side * (box.thickness - 3);
        bar([plate + side * 2, y, -37], [4, 49, 19], silver, fixed);
        bar([plate + side * 6, y, -32], [6, 17, 32], steel, fixed);
        bar([x,y,-1.6], [18, 57, 3], silver);
        cylinder([x,y,-2], [0,0,1], h.diameter, 5, silver);
        cylinder([x,y,-5], [0,0,1], h.diameter - 6, 2, graphite);
        for (const pin of box.info?.drillHoles ?? []) {
          if (pin.kind !== "face" || pin.diameter > 10 || Math.abs(pin.y - y) > 30) continue;
          cylinder([pin.x,pin.y,-3.5], [0,0,1], 6, 2, steel);
        }
        const a = at([x,y,-7]);
        const b = new THREE.Vector3(plate + side * 9,y,-32).applyMatrix4(fixed);
        const rotation = new THREE.Quaternion().setFromUnitVectors(unitY, b.clone().sub(a).normalize());
        const length = a.distanceTo(b);
        rails.add(new THREE.Matrix4().compose(a.lerp(b, 0.5), rotation, scale([13,length,10])), silver);
      }
      if (!hardware || !runner) continue;
      const {right,out,line}=runner;
      const outer=right?box.sizeX:0,front=box.thickness;
      railParts(box,bar);
      if (out > mostOpen) {
        mostOpen = out;
        targets.set("runner", at([outer,line,front-70]).multiplyScalar(0.001));
      }
    }
    batches.forEach((entry) => entry.flush());
  }

  return { root, update, targets, dispose: () => batches.forEach((entry) => entry.dispose()) };
}
