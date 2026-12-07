import type { BazisViewProject } from "@/features/bazis/project-view";

// Сборка по шагам: блок за блоком, внутри блока — деталь за деталью.
// Крепёж шага — это фурнитура, которая скрепляет новую деталь с уже
// поставленными (каждая единица считается один раз, когда встаёт последняя
// из скреплённых ею деталей).

export type AssemblyStep = {
  panel: number;
  blockKey: string;
  blockLabel: string;
  // Номер шага внутри блока (с 1) и сколько шагов в блоке.
  inBlock: number;
  blockSteps: number;
  stage: number;
  attachedTo: number[];
  fasteners: Array<{ name: string; count: number }>;
  tools: string[];
  hint: string;
};

export type AssemblyBlock = {
  key: string;
  label: string;
  first: number;
  last: number;
};

const NO_BLOCK = "Общие детали";

// Корпус → задняя стенка → ящики → фасады.
export function assemblyStage(name: string, thickness: number) {
  const lower = name.toLowerCase();

  // Лицевые (декоративные) боковины и фасады — в самом конце.
  if (/фасад|двер|лицев|декор/.test(lower)) return 3;
  if (/ящ/.test(lower)) return 2;
  if (/хдф|двп|зад/.test(lower) || thickness <= 6) return 1;
  return 0;
}

function corners(panel: BazisViewProject["panels"][number]) {
  const { x, y, sizeX, sizeY, matrix } = panel.box;
  const points: number[][] = [];

  for (const [u, v] of [
    [x, y],
    [x + sizeX, y],
    [x + sizeX, y + sizeY],
    [x, y + sizeY],
  ]) {
    for (const w of [0, panel.thickness]) {
      points.push(
        [0, 1, 2].map(
          (axis) =>
            matrix[axis * 4] * u +
            matrix[axis * 4 + 1] * v +
            matrix[axis * 4 + 2] * w +
            matrix[axis * 4 + 3],
        ),
      );
    }
  }

  return points;
}

export function toolsFor(names: string[]) {
  const tools = new Set<string>();

  for (const name of names.map((item) => item.toLowerCase())) {
    if (/евровинт|конфирмат/.test(name)) tools.add("Шестигранник 4 мм");
    if (/эксцентр|минификс|рафикс|стяжк/.test(name)) tools.add("Отвёртка");
    if (/шуруп|саморез|петл|направля|ручк|mix/.test(name)) {
      tools.add("Шуруповёрт");
    }
    if (/гвозд/.test(name)) tools.add("Молоток");
    if (/шкант|дюбел/.test(name)) tools.add("Клей ПВА");
  }

  return [...tools];
}

function hintFor(stage: number, inBlock: number, attached: boolean) {
  if (stage === 3) {
    return "Навесьте фасад и выставьте зазоры регулировкой петель.";
  }

  if (stage === 2) {
    return "Ящик соберите отдельно на столе, потом поставьте на направляющие.";
  }

  if (stage === 1) {
    return "Проверьте диагонали корпуса: они должны быть равны. Потом закрепите заднюю стенку.";
  }

  if (inBlock === 1) {
    return "Корпус собирайте лёжа на полу, задней стороной на картоне. Начните с этой детали.";
  }

  return attached
    ? "Приставьте деталь к уже стоящим по отверстиям присадки и закрепите."
    : "Поставьте деталь на место по чертежу.";
}

export function planAssemblySteps(project: BazisViewProject) {
  const panels = project.panels;
  const geometry = panels.map((panel) => {
    const points = corners(panel);

    return {
      bottom: Math.min(...points.map((point) => point[1])),
      left: Math.min(...points.map((point) => point[0])),
    };
  });
  // Блоки: по номеру экземпляра (у скопированных модулей одно название).
  const blocks = new Map<
    string,
    {
      key: string;
      label: string;
      panels: number[];
      bottom: number;
      left: number;
    }
  >();

  // Блоки глубже второго уровня (короб и фасад внутри «ящика») собираем
  // вместе: ящик — один блок со своим фасадом, без длинных цепочек имён.
  const blockOf = (panel: BazisViewProject["panels"][number]) => {
    const key = panel.blockId || panel.block || NO_BLOCK;
    const names = (panel.block || NO_BLOCK).split(" / ");
    const path = key.split("/");

    return {
      key: path.length > 2 ? path.slice(0, 2).join("/") : key,
      names: names.slice(0, 2),
    };
  };
  const drawerNumbers = new Map<string, number>();
  const drawerCount = new Map<string, number>();
  const labelOf = (key: string, names: string[]) => {
    if (names.length < 2) return names[0];
    const [module, inner] = names;

    if (/ящик|ящ\b/i.test(inner)) {
      let number = drawerNumbers.get(key);

      if (number === undefined) {
        number = (drawerCount.get(module) ?? 0) + 1;
        drawerCount.set(module, number);
        drawerNumbers.set(key, number);
      }

      return `${module} · ящик ${number}`;
    }

    return `${module} · ${inner}`;
  };

  panels.forEach((panel, index) => {
    const { key, names } = blockOf(panel);
    const block = blocks.get(key) ?? {
      key,
      label: labelOf(key, names),
      panels: [],
      bottom: Infinity,
      left: Infinity,
    };

    block.panels.push(index);
    block.bottom = Math.min(block.bottom, geometry[index].bottom);
    block.left = Math.min(block.left, geometry[index].left);
    blocks.set(key, block);
  });

  // Сначала нижние модули слева направо, потом верхние. Обходим дерево
  // блоков: модуль, сразу его вложенные блоки (ящики), потом соседний модуль.
  // Соседи на одном уровне — снизу вверх и слева направо. Без блока — в конце.
  const pathOf = (block: { key: string }) =>
    block.key === NO_BLOCK ? [NO_BLOCK] : block.key.split("/");
  const subtrees = new Map<string, { bottom: number; left: number }>();

  for (const block of blocks.values()) {
    const path = pathOf(block);

    for (let depth = 1; depth <= path.length; depth += 1) {
      const prefix = path.slice(0, depth).join("/");
      const box = subtrees.get(prefix) ?? { bottom: Infinity, left: Infinity };

      box.bottom = Math.min(box.bottom, block.bottom);
      box.left = Math.min(box.left, block.left);
      subtrees.set(prefix, box);
    }
  }

  const orderedBlocks = [...blocks.values()].sort((a, b) => {
    const noA = a.key === NO_BLOCK ? 1 : 0;
    const noB = b.key === NO_BLOCK ? 1 : 0;

    if (noA !== noB) return noA - noB;

    const pathA = pathOf(a);
    const pathB = pathOf(b);
    let level = 0;

    while (
      level < pathA.length &&
      level < pathB.length &&
      pathA[level] === pathB[level]
    ) {
      level += 1;
    }

    // Один блок внутри другого: сначала внешний.
    if (level === pathA.length || level === pathB.length) {
      return pathA.length - pathB.length;
    }

    const boxA = subtrees.get(pathA.slice(0, level + 1).join("/"))!;
    const boxB = subtrees.get(pathB.slice(0, level + 1).join("/"))!;

    return (
      Math.round(boxA.bottom / 200) - Math.round(boxB.bottom / 200) ||
      boxA.left - boxB.left ||
      pathA[level].localeCompare(pathB[level])
    );
  });

  const neighbors = panels.map(() => new Set<number>());

  for (const [a, b] of project.joints ?? []) {
    neighbors[a]?.add(b);
    neighbors[b]?.add(a);
  }

  const fastenings = project.fastenings ?? [];
  const byPanel = panels.map(() => [] as number[]);

  fastenings.forEach((fastening, index) => {
    for (const panel of fastening.panels) byPanel[panel]?.push(index);
  });

  const placed = new Set<number>();
  const counted = new Set<number>();
  const steps: AssemblyStep[] = [];
  const blockList: AssemblyBlock[] = [];

  for (const block of orderedBlocks) {
    const ranked = [...block.panels].sort((a, b) => {
      const stageA = assemblyStage(panels[a].name, panels[a].thickness);
      const stageB = assemblyStage(panels[b].name, panels[b].thickness);

      return (
        stageA - stageB ||
        Math.round(geometry[a].bottom / 20) -
          Math.round(geometry[b].bottom / 20) ||
        panels[b].length * panels[b].width - panels[a].length * panels[a].width
      );
    });
    const first = steps.length;
    let remaining = ranked;

    while (remaining.length > 0) {
      // Внутри стадии берём деталь, которая крепится к уже стоящим.
      const head = remaining[0];
      const stage = assemblyStage(panels[head].name, panels[head].thickness);
      const next =
        remaining.find(
          (index) =>
            assemblyStage(panels[index].name, panels[index].thickness) ===
              stage && [...neighbors[index]].some((other) => placed.has(other)),
        ) ?? head;

      placed.add(next);
      remaining = remaining.filter((index) => index !== next);
      const nextStage = assemblyStage(
        panels[next].name,
        panels[next].thickness,
      );

      const counts = new Map<string, number>();

      for (const fasteningIndex of byPanel[next] ?? []) {
        const fastening = fastenings[fasteningIndex];

        if (
          !counted.has(fasteningIndex) &&
          fastening.panels.every((panel) => placed.has(panel))
        ) {
          counted.add(fasteningIndex);
          counts.set(fastening.name, (counts.get(fastening.name) ?? 0) + 1);
        }
      }

      const fasteners = [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);
      const attachedTo = [...neighbors[next]].filter(
        (other) => placed.has(other) && other !== next,
      );

      steps.push({
        panel: next,
        blockKey: block.key,
        blockLabel: block.label,
        inBlock: steps.length - first + 1,
        blockSteps: block.panels.length,
        stage: nextStage,
        attachedTo,
        fasteners,
        tools: toolsFor(fasteners.map((item) => item.name)),
        hint: hintFor(
          nextStage,
          steps.length - first + 1,
          attachedTo.length > 0,
        ),
      });
    }

    blockList.push({
      key: block.key,
      label: block.label,
      first,
      last: steps.length - 1,
    });
  }

  return { steps, blocks: blockList };
}
