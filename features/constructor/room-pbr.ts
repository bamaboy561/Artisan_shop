import { photo } from "./room-photo";
import { stock, sampleUrl, resolveSample, fallback } from "./room-stock";
import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { axis, type Room } from "./room-layout";
import { bounds, type Camera, type world } from "./room-world";
import { catalog, catalogColors } from "./room-decors";

type Boxes = ReturnType<typeof world>;
const byColor = new Map(
  Object.entries(catalogColors).map(([k, c]) => [c, catalog[k]]),
);
function geometry(
  points: number[][],
  floor: boolean,
  scale: number,
  phase: number,
) {
  const g = new T.BufferGeometry(),
    xyz: number[] = [],
    uv: number[] = [];
  const p = points.map((q) => new T.Vector3(...q).multiplyScalar(0.001));
  const center = p[0].clone().lerp(p[7], 0.5);
  for (const face of [
    [0, 1, 3, 2],
    [4, 5, 7, 6],
    [0, 4, 6, 2],
    [1, 5, 7, 3],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
  ]) {
    const [a, b, , d] = face.map((k) => p[k]);
    const U = b.clone().sub(a),
      V = d.clone().sub(a);
    const flip = U.clone().cross(V).dot(a.clone().sub(center)) < 0;
    const horizontal = U.length() > V.length();
    for (const k of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      const q = p[face[k]];
      xyz.push(q.x, q.y, q.z);
      const x = k === 1 || k === 2 ? U.length() : 0,
        y = k > 1 ? V.length() : 0;
      if (floor) uv.push(q.z / 1.9, q.x / 2.75);
      else
        uv.push(
          phase + (horizontal ? y : x) / scale,
          (horizontal ? x : y) / scale,
        );
    }
  }
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
export function createEngine(canvas: HTMLCanvasElement) {
  const gl = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFShadowMap;
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.setPixelRatio(Math.min(1.6, devicePixelRatio || 1));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(50, 1, 0.025, 180),
    ray = new T.Raycaster();
  const env = new RoomEnvironment(),
    generator = new T.PMREMGenerator(gl),
    studio = generator.fromScene(env, 0.05);
  env.dispose();
  generator.dispose();
  const probe = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType }),
    cube = new T.CubeCamera(0.03, 60, probe);
  const sky = new T.HemisphereLight(0xfffaff, 0xc9ad93, 1.25),
    sun = new T.DirectionalLight(0xfff5de, 2.6),
    lamp = new T.PointLight(0xffd9aa, 5, 10, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.009;
  scene.add(sky, sun, sun.target, lamp);
  const group = new T.Group();
  scene.add(group);
  const textures = new Map<string, T.Texture>(),
    materials = new Map<string, T.MeshPhysicalMaterial>();
  const manager = new T.LoadingManager();
  let loading = false;
  manager.onStart = () => {
    loading = true;
  };
  manager.onLoad = () => {
    loading = false;
  };
  const loader = new T.TextureLoader(manager);
  let disposed = false,
    dirty = true,
    active: Boxes | undefined,
    night: boolean | undefined,
    frame = 0;
  function texture(url: string) {
    let map = textures.get(url);
    if (!map) {
      map = loader.load(url, () => {
        if (!disposed) {
          dirty = true;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(paint);
        }
      });
      map.colorSpace = T.SRGBColorSpace;
      map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
      map.anisotropy = 4;
      textures.set(url, map);
    }
    return map;
  }
  function clear() {
    for (const obj of group.children) {
      (obj as T.Mesh).geometry.dispose();
    }
    group.clear();
  }
  const outline = new T.LineBasicMaterial({
    color: 0xe77a28,
    transparent: true,
    opacity: 0.86,
  });
  function build(boxes: Boxes) {
    clear();
    const used = new Set<string>();
    active = boxes;
    dirty = true;
    for (const [index, b] of boxes.entries()) {
      const color = b.color,
        floor = ["#e2cfb6", "#e7d6c0", "#e4d2bb"].includes(color);
      const board = stock.get(b.decor ?? "");
      const sample = board
        ? { src: sampleUrl(board.slug), height: board.sheetHeight }
        : (byColor.get(color) ??
          (floor || color === "#bb885c" || color === "#d6b58e"
            ? catalog["Swiss Krono · Дуб Вотан"]
            : undefined));
      const key = color + (b.sheen ?? "") + (board ? sample?.src : "");
      used.add(key);
      let mat = materials.get(key);
      if (!mat) {
        const metal = [
          "#b1b9ba",
          "#869594",
          "#535e5e",
          "#72797b",
          "#596967",
        ].includes(color);
        const glass = color === "#313738",
          stone = color === "#efe8db",
          window = color === "#c1e2ec";
        mat = new T.MeshPhysicalMaterial({
          color: sample
            ? floor
              ? new T.Color(color).multiplyScalar(1.5)
              : 0xffffff
            : color,
          map: board
            ? fallback.has(board.slug)
              ? texture(fallback.get(board.slug)!.src)
              : null
            : sample
              ? texture(sample.src)
              : null,
          envMapIntensity: glass ? 0.24 : metal ? 1.18 : 0.82,
          metalness: metal ? 0.86 : 0,
          roughness: metal
            ? 0.29
            : glass
              ? 0.085
              : stone
                ? 0.245
                : floor
                  ? 0.56
                  : sample
                    ? 0.46
                    : b.wall !== undefined
                      ? 0.9
                      : 0.41,
          clearcoat: glass ? 0.32 : stone ? 0.32 : sample ? 0.14 : 0,
          clearcoatRoughness: 0.18,
          emissive: window ? 0xc1e2ec : 0,
          emissiveIntensity: window ? 1.6 : 0,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        });
        if (b.sheen) {
          mat.roughness =
            b.sheen === "gloss" ? 0.12 : b.sheen === "matte" ? 0.76 : 0.44;
          mat.clearcoat =
            b.sheen === "gloss" ? 0.84 : b.sheen === "matte" ? 0 : 0.19;
          mat.clearcoatRoughness = 0.09;
        }
        if (board && sample && board.imageUrls.length) {
          const material = mat;
          manager.itemStart(key);
          resolveSample(board)
            .then((url) => {
              if (!url || disposed || materials.get(key) !== material) return;
              loader.load(
                url,
                (t) => {
                  if (disposed || materials.get(key) !== material) {
                    t.dispose();
                    return;
                  }
                  t.colorSpace = T.SRGBColorSpace;
                  t.wrapS = t.wrapT = T.MirroredRepeatWrapping;
                  t.anisotropy = 4;
                  textures.set(key, t);
                  material.map = t;
                  material.needsUpdate = true;
                  dirty = true;
                  paint();
                },
                undefined,
                () => {},
              );
            })
            .finally(() => manager.itemEnd(key));
        }
        materials.set(key, mat);
      }
      const g = geometry(
        b.points,
        floor,
        sample ? sample.height * 0.001 : 1,
        (index * 0.38196) % 1,
      );
      const mesh = new T.Mesh(g, mat);
      mesh.castShadow = !floor && color !== "#c1e2ec";
      mesh.receiveShadow = true;
      mesh.userData = { id: b.id, wall: b.wall };
      group.add(mesh);
      if (b.id) {
        const lines = new T.LineSegments(new T.EdgesGeometry(g, 20), outline);
        lines.userData = { edge: b.id };
        lines.visible = false;
        group.add(lines);
      }
    }
    for (const [key, mat] of materials)
      if (!used.has(key)) {
        mat.dispose();
        materials.delete(key);
        textures.get(key)?.dispose();
        textures.delete(key);
      }
  }
  function paint() {
    if (disposed || !canvas.clientWidth) return;
    if (dirty) {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
      scene.environment = studio.texture;
      scene.environmentIntensity = night ? 0.48 : 0.85;
      const edges = group.children.filter((o) => o.userData.edge && o.visible);
      edges.forEach((o) => (o.visible = false));
      scene.background = new T.Color(night ? 0x786044 : 0x939ba1);
      cube.update(gl, scene);
      scene.background = null;
      edges.forEach((o) => (o.visible = true));
      scene.environment = probe.texture;
      scene.environmentIntensity = night ? 0.41 : 0.46;
      dirty = false;
    }
    if (gl.getContext().isContextLost()) throw Error("WebGL context lost");
    gl.render(scene, camera);
    const ctx = canvas.getContext("2d")!;
    if (canvas.width !== gl.domElement.width)
      canvas.width = gl.domElement.width;
    if (canvas.height !== gl.domElement.height)
      canvas.height = gl.domElement.height;
    ctx.drawImage(gl.domElement, 0, 0);
  }
  function draw(
    room: Room,
    boxes: Boxes,
    cam: Camera,
    id: string,
    cut: boolean,
    evening: boolean,
  ) {
    if (active !== boxes) build(boxes);
    if (night !== evening) {
      night = evening;
      dirty = true;
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight || 1;
    if (
      gl.domElement.width !== Math.floor(w * gl.getPixelRatio()) ||
      gl.domElement.height !== Math.floor(h * gl.getPixelRatio())
    )
      gl.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov =
      (2 * Math.atan(h / 2 / Math.min(w * 0.93, h * 1.16)) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    const aim = new T.Vector3(
      Math.sin(cam.yaw) * Math.cos(cam.pitch),
      Math.sin(cam.pitch),
      Math.cos(cam.yaw) * Math.cos(cam.pitch),
    );
    camera.position
      .set(cam.x * 0.001, cam.y * 0.001, cam.z * 0.001)
      .addScaledVector(aim, cam.radius * 0.001);
    camera.lookAt(camera.position.clone().sub(aim));
    const b = bounds(room),
      x = b.x * 0.001,
      z = b.z * 0.001;
    const hidden = room.walls.map((w) => {
      const g = axis(w);
      return (
        cut &&
        cam.radius > 0 &&
        g.local({ x: b.x, y: b.z }).y *
          g.local({ x: camera.position.x * 1000, y: camera.position.z * 1000 })
            .y <
          0
      );
    });
    for (const obj of group.children) {
      if (obj.userData.edge) {
        obj.visible = obj.userData.edge === id;
        continue;
      }
      const visible = !hidden[obj.userData.wall];
      if (obj.visible !== visible) dirty = true;
      obj.visible = visible;
    }
    const span = Math.max(4, Math.hypot(b.w, b.d) / 1800);
    Object.assign(sun.shadow.camera, {
      left: -span,
      right: span,
      bottom: -span,
      top: span,
      near: 0.1,
      far: span * 5 + 15,
    });
    sun.shadow.camera.updateProjectionMatrix();
    const win = room.openings.find((o) => o.type === "window"),
      wall = room.walls.find((a) => a.id === win?.wall);
    const p =
      win && wall
        ? axis(wall).point(win.offset + win.width / 2)
        : { x: b.x + 3000, y: b.z + 1800 };
    sun.position.set(x + (p.x - b.x) * 0.002, 3.35, z + (p.y - b.z) * 0.002);
    sun.target.position.set(x, 0, z);
    sun.intensity = evening ? 0.6 : 3.3;
    sky.intensity = evening ? 0.51 : 1.24;
    lamp.position.set(x, 2.56, z);
    lamp.intensity = evening ? 8 : 1.1;
    gl.toneMappingExposure = evening ? 0.98 : 0.99;
    cube.position.set(x, 1.53, z);
    paint();
    return (px: number, py: number) => {
      ray.setFromCamera(
        new T.Vector2((px / w) * 2 - 1, 1 - (py / h) * 2),
        camera,
      );
      return ray.intersectObjects(
        group.children.filter((o) => o.visible && !o.userData.edge),
        false,
      )[0]?.object.userData.id as string | undefined;
    };
  }
  return {
    draw,
    photo: (
      out: HTMLCanvasElement,
      progress: (s: string) => void,
      width: number,
    ) => {
      let cancel: (() => void) | undefined,
        timer = 0;
      function start() {
        if (disposed) return;
        if (loading) {
          progress("Загрузка текстур…");
          timer = window.setTimeout(start, 100);
          return;
        }
        progress("Подготовка сцены…");
        try {
          cancel = photo(scene, camera, out, !!night, progress, width);
        } catch {
          progress("Трассировка недоступна. Показан быстрый вид.");
        }
      }
      start();
      return () => {
        clearTimeout(timer);
        cancel?.();
      };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      clear();
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      outline.dispose();
      studio.dispose();
      probe.dispose();
      sun.shadow.dispose();
      gl.dispose();
    },
  };
}
