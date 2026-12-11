// Файлы 3D-моделей мебели (SketchUp, PRO100 и др.), которые сайт читает
// так же, как проект Базиса. Отдельно от model-import, чтобы проверка
// расширения не тянула three.js в общий код.
export const MODEL_FILE = /\.(skp|obj|dae|3ds|fbx|glb|gltf)$/i;

// Расширения для окна выбора файла: модели и рабочий файл PRO100. Файл
// .sto сайт не читает, но выбрать его дать надо: иначе человек не поймёт,
// почему файл серый, и не увидит подсказку.
export const MODEL_FILE_ACCEPT = ".skp,.obj,.dae,.3ds,.fbx,.glb,.gltf,.sto";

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

// Что загружать из программы, чтобы сайт прочитал проект. Пункты меню взяты
// из SketchUp («Файл → Экспорт → 3D-модель») и PRO100 («Файл → Экспорт» в
// версии 6, «Отчёты и расчёты → Сохранить» во всех версиях).
export const PROGRAM_GUIDES: Record<
  DesignProgram,
  { title: string; note: string; steps: string[] }
> = {
  sketchup: {
    title: "SketchUp",
    note: "Кромки и присадки в файлах SketchUp нет: кромку отметьте в списке деталей после загрузки.",
    steps: [
      "Загрузите сам файл проекта .skp: появятся макет и список деталей. Каждая деталь в модели должна быть объёмной (группа или компонент), название детали берётся из названия группы.",
      "Если файл не прочитался: «Файл → Экспорт → 3D-модель», тип COLLADA (.dae) или OBJ (.obj), и загрузите этот файл.",
      "Только список деталей: в расширении OpenCutList нажмите «Экспорт» и загрузите файл .csv — размеры, количество, материал и кромка перенесутся.",
    ],
  },
  pro100: {
    title: "PRO100",
    note: "Рабочий файл .sto открывает только сама программа — его можно приложить к заявке для менеджера.",
    steps: [
      "3D-модель (PRO100 версии 6): «Файл → Экспорт», тип файла OBJ (.obj). Загрузите этот файл: появятся макет и список деталей.",
      "Список деталей (любая версия): «Инструменты → Отчёты и расчёты», вкладка «Список деталей», кнопка «Сохранить…», тип .csv. Загрузите этот файл.",
    ],
  },
};

// Рабочий файл программы, который сайт не читает: какая это программа.
export function nativeProgram(fileName: string): DesignProgram | null {
  if (/\.(sto|meb)$/i.test(fileName)) return "pro100";
  return null;
}

export function nativeFileMessage(fileName: string) {
  const program = nativeProgram(fileName);
  if (!program) return null;
  const guide = PROGRAM_GUIDES[program];

  return `Этот файл открывает только ${guide.title}. Сохраните проект так: ${guide.steps.join(" ")}`;
}

// Текст ошибки, когда модель не прочиталась.
export function modelReadError(fileName: string, reason: unknown) {
  const message = reason instanceof Error ? reason.message : "";

  if (/детал/.test(message)) return message;
  if (/\.skp$/i.test(fileName)) {
    return message === "skp-size"
      ? "Файл SketchUp больше 60 МБ. Удалите из модели лишнее (технику, декор) или сохраните её как .dae: «Файл → Экспорт → 3D-модель»."
      : "Не получилось прочитать этот файл SketchUp. Сохраните модель как .dae: «Файл → Экспорт → 3D-модель», тип COLLADA, и загрузите её.";
  }

  return "Не получилось прочитать модель. Сохраните её из программы как .obj или .dae и загрузите снова.";
}
