// Файлы 3D-моделей мебели (SketchUp, Pro100 и др.), которые сайт читает
// так же, как проект Базиса. Отдельно от model-import, чтобы проверка
// расширения не тянула three.js в общий код.
export const MODEL_FILE = /\.(obj|dae|3ds|fbx|glb|gltf)$/i;

export function isModelFile(file: File) {
  return MODEL_FILE.test(file.name);
}
