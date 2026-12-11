// Файлы 3D-моделей мебели (SketchUp, PRO100 и др.), которые сайт читает
// так же, как проект Базиса. Отдельно от model-import, чтобы проверка
// расширения не тянула three.js в общий код.
export const MODEL_FILE = /\.(obj|dae|3ds|fbx|glb|gltf)$/i;

// Расширения для окна выбора файла: модели и «родные» файлы программ.
// Родные файлы (.skp, .sto) сайт не читает, но выбрать их дать надо:
// иначе человек не поймёт, почему файл серый, и не увидит подсказку.
export const MODEL_FILE_ACCEPT = ".obj,.dae,.3ds,.fbx,.glb,.gltf,.skp,.sto";

// То, что можно приложить к заявке вместе с моделью (.mtl — материалы .obj).
export const REQUEST_MODEL_EXTENSIONS = [
  ".obj",
  ".mtl",
  ".dae",
  ".3ds",
  ".fbx",
  ".glb",
  ".gltf",
  ".skp",
];
export const REQUEST_MODEL_ACCEPT = REQUEST_MODEL_EXTENSIONS.join(",");

export function isModelFileName(fileName: string) {
  return MODEL_FILE.test(fileName);
}

export function isModelFile(file: File) {
  return isModelFileName(file.name);
}

export type DesignProgram = "sketchup" | "pro100";

// Как сохранить проект из программы, чтобы сайт его прочитал. Пункты меню
// взяты из SketchUp («Файл → Экспорт → 3D-модель») и PRO100 («Файл →
// Экспорт» в версии 6, «Отчёты и расчёты → Сохранить» во всех версиях).
export const PROGRAM_GUIDES: Record<
  DesignProgram,
  { title: string; native: string; steps: string[] }
> = {
  sketchup: {
    title: "SketchUp",
    native: ".skp",
    steps: [
      "3D-модель: «Файл → Экспорт → 3D-модель», тип файла COLLADA (.dae) или OBJ (.obj). Загрузите этот файл: появятся макет и список деталей.",
      "Только список деталей: в расширении OpenCutList нажмите «Экспорт» и загрузите файл .csv — размеры, количество, материал и кромка перенесутся.",
    ],
  },
  pro100: {
    title: "PRO100",
    native: ".sto",
    steps: [
      "3D-модель (PRO100 версии 6): «Файл → Экспорт», тип файла OBJ (.obj). Загрузите этот файл: появятся макет и список деталей.",
      "Список деталей (любая версия): «Инструменты → Отчёты и расчёты», вкладка «Список деталей», кнопка «Сохранить…», тип .csv. Загрузите этот файл.",
    ],
  },
};

// Родной файл программы, который сайт не читает: какая это программа.
export function nativeProgram(fileName: string): DesignProgram | null {
  if (/\.(skp|skb)$/i.test(fileName)) return "sketchup";
  if (/\.(sto|meb)$/i.test(fileName)) return "pro100";
  return null;
}

export function nativeFileMessage(fileName: string) {
  const program = nativeProgram(fileName);
  if (!program) return null;
  const guide = PROGRAM_GUIDES[program];

  return `Файл ${guide.native} — это рабочий файл ${guide.title}, его читает только сама программа. Сохраните проект так: ${guide.steps.join(" ")}`;
}
