import * as T from "three";
import { DenoiseMaterial, WebGLPathTracer } from "three-gpu-pathtracer";
export function photo(
  source: T.Scene,
  camera: T.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  night: boolean,
  progress: (s: string) => void,
  width: number,
) {
  const gl = new T.WebGLRenderer({ preserveDrawingBuffer: true });
  gl.setSize(width, Math.round(width / camera.aspect), false);
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = night ? 1.05 : 1;
  const scene = new T.Scene(),
    cam = camera.clone();
  scene.background = new T.Color(night ? 0x39343b : 0xe3e7e8);
  const sky = new Float32Array(128 * 64 * 4);
  for (let i = 0; i < 128 * 64; i++) {
    const s = (0.25 + (0.68 * Math.floor(i / 128)) / 64) * (night ? 0.22 : 1);
    sky.set([s * 0.95, s, s * 1.08, 1], i * 4);
  }
  const env = new T.DataTexture(sky, 128, 64, T.RGBAFormat, T.FloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  scene.environment = env;
  const box = new T.Box3();
  source.traverseVisible((o) => {
    if (o instanceof T.Mesh) {
      const mesh = o.clone(false);
      if (o.material.map && !o.material.map.image) {
        mesh.material = o.material.clone();
        mesh.material.map = null;
      }
      scene.add(mesh);
      box.expandByObject(mesh);
    }
    if (o instanceof T.DirectionalLight) {
      const sun = o.clone();
      sun.target.position.copy(o.target.position);
      scene.add(sun, sun.target);
    }
  });
  const center = box.getCenter(new T.Vector3());
  const lamp = new T.RectAreaLight(
    night ? 0xffdaaa : 0xfff6ed,
    night ? 5 : 1.15,
    2,
    1.4,
  );
  lamp.position.set(center.x, 2.78, center.z);
  lamp.lookAt(center.x, 0, center.z);
  scene.add(lamp);
  scene.updateMatrixWorld(true);
  cam.updateMatrixWorld(true);
  if (canvas.width !== gl.domElement.width) canvas.width = gl.domElement.width;
  if (canvas.height !== gl.domElement.height)
    canvas.height = gl.domElement.height;
  const ctx = canvas.getContext("2d")!;
  const tracer = new WebGLPathTracer(gl);
  tracer.textureSize.set(512, 512);
  tracer.tiles.set(2, 2);
  const passes = width === 480 ? 16 : 96;
  tracer.bounces = width === 480 ? 3 : 5;
  const filter = new DenoiseMaterial({
    sigma: 2.5,
    kSigma: 1.2,
    threshold: 0.14,
  });
  tracer.renderToCanvasCallback = (target, renderer, quad) => {
    if (!Number.isInteger(tracer.samples)) return;
    const original = quad.material;
    filter.map = target.texture;
    filter.threshold = Math.max(0.045, 0.8 / Math.sqrt(tracer.samples));
    quad.material = filter;
    try {
      quad.render(renderer);
    } finally {
      quad.material = original;
    }
  };
  tracer.minSamples = 1;
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  tracer.filterGlossyFactor = 0.55;
  let frame = 0,
    disposed = false,
    previous = -1;
  function stop() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    filter.dispose();
    tracer.dispose();
    env.dispose();
    gl.dispose();
    gl.forceContextLoss();
  }
  function loop() {
    if (disposed) return;
    try {
      tracer.renderSample();
      const sample = Math.floor(tracer.samples);
      if (sample > previous && sample > 0) {
        ctx.drawImage(gl.domElement, 0, 0);
        progress(sample + " / " + passes + " проходов");
        previous = sample;
      }
      if (sample < passes) frame = requestAnimationFrame(loop);
      else stop();
    } catch {
      progress("Ошибка рендера. Проверьте поддержку WebGL 2.");
      stop();
    }
  }
  try {
    tracer.setScene(scene, cam);
    frame = requestAnimationFrame(loop);
  } catch (e) {
    stop();
    throw e;
  }
  return stop;
}
