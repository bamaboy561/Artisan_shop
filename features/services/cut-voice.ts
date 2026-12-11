import type { ImportedDetail, ImportedEdgeSide } from "./cut-list-import";

// Диктовка кроя: превращаем распознанную фразу в детали. Понимаем русский
// и кыргызский вперемешку, числа словами и цифрами:
// «шестьсот на четыреста, две штуки, кромка кругом»,
// «алты жүз төрт жүзгө, эки даана, кромка узун жагына».

export type VoiceLanguage = "ru" | "ky";

export type VoiceDetail = ImportedDetail & {
  /** Что услышали: показываем под строкой, чтобы человек сверил. */
  heard: string;
  /** Название придумали сами («Деталь»), его можно перенумеровать. */
  autoTitle: boolean;
  /** Что проверить глазами: не хватает размера, размер странный. */
  warnings: string[];
};

export type VoiceParseResult = {
  details: VoiceDetail[];
  /** «Отмена», «удали последнюю» — убрать последнюю услышанную деталь. */
  command: "undo" | null;
};

const SIDE_ORDER: ImportedEdgeSide[] = ["top", "right", "bottom", "left"];
const LONG_SIDES: ImportedEdgeSide[] = ["top", "bottom"];
const SHORT_SIDES: ImportedEdgeSide[] = ["right", "left"];

// Самый большой лист в продаже — около 4,2 м (столешница). Всё, что
// больше, почти наверняка ослышка.
const MAX_SIZE_MM = 4200;
const MIN_SIZE_MM = 20;

/** Кыргызские ө, ү, ң распознавалки пишут по-разному — сводим к одному. */
function fold(word: string) {
  return word
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/ө/g, "о")
    .replace(/ү/g, "у")
    .replace(/ң/g, "н");
}

const UNITS: Record<string, number> = {
  ноль: 0,
  нол: 0,
  один: 1,
  одна: 1,
  одну: 1,
  одно: 1,
  одной: 1,
  одного: 1,
  два: 2,
  две: 2,
  двух: 2,
  три: 3,
  трех: 3,
  четыре: 4,
  четырех: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  // кыргызча
  бир: 1,
  эки: 2,
  уч: 3,
  торт: 4,
  беш: 5,
  алты: 6,
  жети: 7,
  сегиз: 8,
  тогуз: 9,
};

const TEENS: Record<string, number> = {
  десять: 10,
  одиннадцать: 11,
  двенадцать: 12,
  тринадцать: 13,
  четырнадцать: 14,
  пятнадцать: 15,
  шестнадцать: 16,
  семнадцать: 17,
  восемнадцать: 18,
  девятнадцать: 19,
};

const TENS: Record<string, number> = {
  двадцать: 20,
  тридцать: 30,
  сорок: 40,
  пятьдесят: 50,
  шестьдесят: 60,
  семьдесят: 70,
  восемьдесят: 80,
  девяносто: 90,
  // кыргызча: «он беш» — 15, поэтому «он» идёт как десяток
  он: 10,
  жыйырма: 20,
  отуз: 30,
  кырк: 40,
  элуу: 50,
  алтымыш: 60,
  жетимиш: 70,
  сексен: 80,
  токсон: 90,
};

const HUNDREDS: Record<string, number> = {
  сто: 100,
  двести: 200,
  триста: 300,
  четыреста: 400,
  пятьсот: 500,
  шестьсот: 600,
  семьсот: 700,
  восемьсот: 800,
  девятьсот: 900,
};

const KY_HUNDRED = "жуз";
const THOUSAND = /^(тысяч[аиу]?|тыща|тыщи|мин)$/;

// Кыргызские падежные окончания у числительных: «жүзгө», «элүүгө»,
// «экиден», «төрттөн». Дательный падеж заодно значит «на»: 600-гө 400.
const KY_SUFFIX = /(го|га|ге|ко|ка|ке|дон|дан|ден|тон|тан|тен)$/;
const KY_DATIVE = /(го|га|ге|ко|ка|ке)$/;

type NumberWord =
  | { kind: "unit" | "teen" | "ten" | "hundred"; value: number }
  | { kind: "kyHundred" }
  | { kind: "thousand" };

function lookupNumberWord(word: string): NumberWord | null {
  if (word in HUNDREDS) return { kind: "hundred", value: HUNDREDS[word] };
  if (word in TENS) return { kind: "ten", value: TENS[word] };
  if (word in TEENS) return { kind: "teen", value: TEENS[word] };
  if (word in UNITS) return { kind: "unit", value: UNITS[word] };
  if (word === KY_HUNDRED) return { kind: "kyHundred" };
  if (THOUSAND.test(word)) return { kind: "thousand" };
  return null;
}

/** Числительное, в том числе с кыргызским окончанием. */
function numberWord(
  word: string,
): { word: NumberWord; dative: boolean } | null {
  const exact = lookupNumberWord(word);
  if (exact) return { word: exact, dative: false };

  const stem = word.replace(KY_SUFFIX, "");
  if (stem !== word && stem.length >= 2) {
    const found = lookupNumberWord(stem);
    // Русские слова так не склоняются: «стога» — не число.
    if (found && isKyrgyzNumber(stem)) {
      return { word: found, dative: KY_DATIVE.test(word) };
    }
  }

  return null;
}

const KY_NUMBER_WORDS = new Set([
  "нол",
  "бир",
  "эки",
  "уч",
  "торт",
  "беш",
  "алты",
  "жети",
  "сегиз",
  "тогуз",
  "он",
  "жыйырма",
  "отуз",
  "кырк",
  "элуу",
  "алтымыш",
  "жетимиш",
  "сексен",
  "токсон",
  "жуз",
  "мин",
]);

function isKyrgyzNumber(stem: string) {
  return KY_NUMBER_WORDS.has(stem);
}

type Token =
  | {
      type: "number";
      value: number;
      /** После числа стоял дательный падеж («жүзгө») — дальше второй размер. */
      dative: boolean;
      /** Число сказано цифрами вместе с «шт»: «2шт». */
      quantity?: boolean;
    }
  | { type: "word"; text: string; raw: string }
  | { type: "break" };

const CM_WORD = /^(см|сантиметр(а|ов)?|сантим)$/;
const M_WORD = /^(м|метр(а|ов)?)$/;
const MM_WORD = /^(мм|миллиметр(а|ов)?|мил)$/;

const QUANTITY_WORD =
  /^(шт|штук[аиу]?|штучк[аиу]|даана|даанадан|дана|детал[ьией]+|раз[а]?)$/;

type RawToken =
  | { type: "digits"; value: number; text: string }
  | { type: "word"; text: string; raw: string }
  | { type: "comma" }
  | { type: "break" };

const SEPARATOR_WORDS = /^(на|x|х|умножить|by|жана)$/;

/** Разбивает фразу на слова, числа и границы деталей. */
function tokenize(input: string): Token[] {
  const prepared = input
    .replace(/[  ]/g, " ")
    // «600х400», «600*400», «600×400» → «600 на 400»
    .replace(/(\d)\s*[xх×*]\s*(?=\d)/gi, "$1 на ")
    // «2шт», «10см» → отделяем единицу от числа
    .replace(/(\d)([a-zа-яёөүң])/gi, "$1 $2")
    // точка и запятая внутри числа остаются, остальные — знаки препинания
    .replace(/(\d)[.,](?=\d)/g, "$1@")
    .replace(/[.;!?\n]+/g, " | ")
    .replace(/,/g, " , ")
    .replace(/[:()«»"'—–-]+/g, " ")
    .replace(/@/g, ".");

  const words = prepared.split(/\s+/).filter(Boolean);
  const raw: RawToken[] = words.map((word) => {
    if (word === "|") return { type: "break" };
    if (word === ",") return { type: "comma" };
    if (/^\d+(\.\d+)?$/.test(word)) {
      return { type: "digits", value: Number(word), text: word };
    }
    return { type: "word", text: fold(word), raw: word };
  });

  const tokens: Token[] = [];
  let index = 0;

  while (index < raw.length) {
    const item = raw[index];

    if (item.type === "break") {
      tokens.push({ type: "break" });
      index += 1;
      continue;
    }

    if (item.type === "comma") {
      index += 1;
      continue;
    }

    if (item.type === "word" && item.text === "полметра") {
      tokens.push({ type: "number", value: 500, dative: false });
      index += 1;
      continue;
    }

    if (item.type === "word" && /^полтор[аы]$/.test(item.text)) {
      const unit = raw[index + 1];
      if (unit?.type === "word" && M_WORD.test(unit.text)) {
        tokens.push({ type: "number", value: 1500, dative: false });
        index += 2;
        continue;
      }
    }

    if (item.type === "digits") {
      // «1 200», «2 750»: распознавалка отделяет тысячи пробелом. После
      // другого числа это уже количество и новый размер: «400 2 800».
      const next = raw[index + 1];
      const previous = tokens[tokens.length - 1];
      if (
        previous?.type !== "number" &&
        raw[index - 1]?.type !== "comma" &&
        /^[1-4]$/.test(item.text) &&
        next?.type === "digits" &&
        /^\d{3}$/.test(next.text)
      ) {
        tokens.push({
          type: "number",
          value: item.value * 1000 + next.value,
          dative: false,
        });
        index += 2;
        continue;
      }
      tokens.push({ type: "number", value: item.value, dative: false });
      index += 1;
      continue;
    }

    const spoken = readSpokenNumber(raw, index);
    if (spoken) {
      // «Шестьсот три штуки» — это 600 и 3 штуки, а не 603 штуки:
      // последнее слово перед «штук» уходит в количество.
      const after = raw[spoken.next];
      const split =
        spoken.tail > 0 &&
        spoken.value - spoken.tail >= 100 &&
        after?.type === "word" &&
        QUANTITY_WORD.test(after.text);
      if (split) {
        tokens.push(
          { type: "number", value: spoken.value - spoken.tail, dative: false },
          { type: "number", value: spoken.tail, dative: spoken.dative },
        );
      } else {
        tokens.push({
          type: "number",
          value: spoken.value,
          dative: spoken.dative,
        });
      }
      index = spoken.next;
      continue;
    }

    tokens.push(item);
    index += 1;
  }

  return tokens;
}

/**
 * Читает число словами с позиции start, пока слова складываются в одно
 * число: «тысяча двести пятьдесят», «бир миң эки жүз элүү». Два числа
 * подряд («шестьсот четыреста», «алты жүз төрт жүз») делятся сами: после
 * сотен не может идти ещё одна сотня.
 */
function readSpokenNumber(
  raw: RawToken[],
  start: number,
): { value: number; next: number; dative: boolean; tail: number } | null {
  const wordAt = (position: number) => {
    const item = raw[position];
    return item?.type === "word" ? numberWord(item.text) : null;
  };

  let thousands = 0;
  let hasThousands = false;
  let group = 0;
  // Разряд последнего слова в группе: 3 — сотни, 2 — десятки, 1 — единицы.
  let rank = 4;
  let index = start;
  let consumed = false;
  let dative = false;
  // Последнее слово числа, если это единицы или десятки.
  let tail = 0;

  while (!dative) {
    const current = wordAt(index);
    if (!current) break;
    const { word } = current;

    if (word.kind === "thousand") {
      if (hasThousands || group >= 100) break;
      thousands = (group || 1) * 1000;
      hasThousands = true;
      group = 0;
      rank = 4;
      tail = 0;
    } else if (word.kind === "kyHundred") {
      // «жүз» без числа перед ним — сто.
      if (rank <= 3) break;
      group += 100;
      rank = 3;
      tail = 0;
    } else if (word.kind === "unit") {
      const after = wordAt(index + 1);
      if (after?.word.kind === "kyHundred") {
        // «эки жүз» — двести
        if (rank <= 3) break;
        group += word.value * 100;
        rank = 3;
        tail = 0;
        index += 1;
        dative = after.dative;
        consumed = true;
        index += 1;
        continue;
      }
      if (
        after?.word.kind === "thousand" &&
        !hasThousands &&
        group > 0 &&
        rank > 1
      ) {
        // «шестьсот две тысячи» не бывает: «две тысячи» — новое число.
        break;
      }
      if (rank <= 1) break;
      group += word.value;
      rank = 1;
      tail = word.value;
    } else if (word.kind === "teen") {
      if (rank <= 2) break;
      group += word.value;
      rank = 1;
      tail = word.value;
    } else if (word.kind === "ten") {
      if (rank <= 2) break;
      group += word.value;
      rank = 2;
      tail = word.value;
    } else {
      if (rank <= 3) break;
      group += word.value;
      rank = 3;
      tail = 0;
    }

    dative = current.dative;
    consumed = true;
    index += 1;
  }

  if (!consumed) return null;
  return { value: thousands + group, next: index, dative, tail };
}

const QUANTITY_LABEL = /^(количество|кол|колво|саны|санда)$/;

const EDGE_WORD = /^(кромк|кромоч|закромк|кромлен)/;
const NO_WORD = /^(без|нет|жок|не|кереги|эмес)$/;
const LENGTH_LABEL =
  /^(длина|длиной|длину|высота|высотой|высоту|узуну|узундугу|бийиктиги)$/;
const WIDTH_LABEL =
  /^(ширина|шириной|ширину|глубина|глубиной|туурасы|эни|кендиги)$/;
const ALL_WORD =
  /^(кругом|круг[уа]?|вкруговую|периметр[уа]?|все|всех|везде|полностью|тегерете|тегерек|айланта|айландыра|бардык|баары|бут|бутун)$/;
const LONG_WORD = /^(длинн|длин[аеыу]|вдоль|узун)/;
const SHORT_WORD = /^(коротк|ширин|торц|торец|поперек|кыска|туура|эни$|энине)/;
const SIDE_WORD = /^(сторон|жаг|жак|тарап|тараб)/;
const NEXT_WORD =
  /^(следующ(ая|ий|ую|ее)|дальше|далее|потом|затем|кийинки|андан)$/;
const UNDO_PHRASE =
  /(^|\s)(отмена|отмени(ть)?|удали(ть)?|убери|убрать|не то|стереть|сотри|очур|очуруп|жок кыл)(\s|$)/;
// Слова, которые не идут в название детали.
const FILLER_WORD =
  /^(деталь|детали|размер|размеры|размером|и|а|с|со|по|в|у|мм|миллиметров|это|так|ну|значит|еще|плюс|олчому|олчом|дагы|менен|кийин|боюнча|кылып|болот|болсун)$/;

function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function normalizeSides(sides: Iterable<ImportedEdgeSide>) {
  const set = new Set(sides);
  return SIDE_ORDER.filter((side) => set.has(side));
}

function takeSides(group: ImportedEdgeSide[], count: number) {
  return group.slice(0, Math.max(0, Math.min(count, group.length)));
}

/** Одна деталь из её слов и чисел. */
function parseSegment(tokens: Token[], heard: string): VoiceDetail | null {
  const used = new Array<boolean>(tokens.length).fill(false);
  const word = (index: number) => {
    const token = tokens[index];
    return token?.type === "word" ? token.text : "";
  };
  const isNumber = (index: number) => tokens[index]?.type === "number";
  const numberAt = (index: number) => {
    const token = tokens[index];
    return token?.type === "number" ? token.value : 0;
  };

  // 1. Единицы длины: «шестьдесят сантиметров», «метр двадцать».
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];

    if (token.type === "number") {
      const unit = word(index + 1);
      if (CM_WORD.test(unit)) {
        token.value *= 10;
        used[index + 1] = true;
      } else if (M_WORD.test(unit)) {
        token.value *= 1000;
        used[index + 1] = true;
        // «метр двадцать» — метр и двадцать сантиметров
        if (isNumber(index + 2) && numberAt(index + 2) < 100) {
          const tail = tokens[index + 2];
          const tailUnit = word(index + 3);
          if (tail.type === "number" && !QUANTITY_WORD.test(tailUnit)) {
            token.value += tail.value * 10;
            token.dative = tail.dative;
            used[index + 2] = true;
            if (CM_WORD.test(tailUnit)) used[index + 3] = true;
          }
        }
      } else if (MM_WORD.test(unit)) {
        used[index + 1] = true;
      }
    } else if (
      token.type === "word" &&
      !used[index] &&
      M_WORD.test(token.text) &&
      token.text !== "м" &&
      !isNumber(index - 1)
    ) {
      // «метр на шестьсот», «метр двадцать на шестьсот»
      let value = 1000;
      if (isNumber(index + 1) && numberAt(index + 1) < 100) {
        if (!QUANTITY_WORD.test(word(index + 2))) {
          value += numberAt(index + 1) * 10;
          used[index + 1] = true;
        }
      }
      tokens[index] = { type: "number", value, dative: false };
    }
  }

  // «Длина шестьсот, ширина четыреста» — размеры названы по именам.
  let labelledLength = -1;
  let labelledWidth = -1;
  for (let index = 0; index < tokens.length; index += 1) {
    const text = word(index);
    if (!text || !isNumber(index + 1) || used[index + 1]) continue;
    if (QUANTITY_WORD.test(word(index + 2))) continue;
    if (LENGTH_LABEL.test(text) && labelledLength < 0) {
      labelledLength = index + 1;
      used[index] = true;
    } else if (WIDTH_LABEL.test(text) && labelledWidth < 0) {
      labelledWidth = index + 1;
      used[index] = true;
    }
  }
  if (labelledLength >= 0) used[labelledLength] = true;
  if (labelledWidth >= 0) used[labelledWidth] = true;

  // 2. Кромка.
  let edgeMentioned = false;
  let edgeNone = false;
  let edgeAll = false;
  let longCount = 0;
  let shortCount = 0;
  let longMentioned = false;
  let shortMentioned = false;
  let bareSideCount = 0;

  const countBefore = (index: number) => {
    // «с двух длинных сторон», «одна короткая», «эки узун жагына»
    for (let back = 1; back <= 2; back += 1) {
      const position = index - back;
      if (position < 0) break;
      if (isNumber(position) && !used[position]) {
        const value = numberAt(position);
        if (value >= 1 && value <= 4) {
          used[position] = true;
          return value;
        }
        break;
      }
      const text = word(position);
      if (/^(обе|обеих|оба|эки)$/.test(text)) return 2;
      if (!/^(с|со|по|на|из|и)$/.test(text) && !SIDE_WORD.test(text)) break;
    }
    return 0;
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const text = word(index);
    if (!text || used[index]) continue;

    if (EDGE_WORD.test(text)) {
      edgeMentioned = true;
      used[index] = true;
      // «без кромки», «кромка жок», «кромки нет», «кромкасыз»,
      // «кромка не надо», «кромканын кереги жок»
      if (/сыз$|сиз$/.test(text)) edgeNone = true;
      if (word(index - 1) === "без") {
        edgeNone = true;
        used[index - 1] = true;
      }
      for (let ahead = 1; ahead <= 2; ahead += 1) {
        const following = word(index + ahead);
        if (!NO_WORD.test(following) || following === "без") continue;
        edgeNone = true;
        for (let mark = 1; mark <= ahead + 1; mark += 1) {
          const marked = word(index + mark);
          if (NO_WORD.test(marked) || /^(надо|нужн[оаы]|керек)$/.test(marked)) {
            used[index + mark] = true;
          }
        }
        break;
      }
      continue;
    }

    if (ALL_WORD.test(text)) {
      // «все» считаем кромкой только рядом со словом «кромка» или
      // «стороны»; «кругом», «тегерете» понятны и сами.
      const strong =
        /^(кругом|вкруговую|периметр|тегерете|айланта|айландыра)/.test(text);
      const nearSide =
        SIDE_WORD.test(word(index + 1)) ||
        SIDE_WORD.test(word(index + 2)) ||
        EDGE_WORD.test(word(index - 1)) ||
        EDGE_WORD.test(word(index + 1)) ||
        word(index - 1) === "по" ||
        word(index - 1) === "со";
      if (strong || nearSide) {
        edgeAll = true;
        used[index] = true;
      }
      continue;
    }

    if (LONG_WORD.test(text)) {
      longCount = Math.max(longCount, countBefore(index));
      longMentioned = true;
      used[index] = true;
      continue;
    }

    if (SHORT_WORD.test(text)) {
      shortCount = Math.max(shortCount, countBefore(index));
      shortMentioned = true;
      used[index] = true;
      continue;
    }

    if (SIDE_WORD.test(text)) {
      used[index] = true;
      const count = countBefore(index);
      if (count) bareSideCount = count;
    }
  }

  let edgedSides: ImportedEdgeSide[] = [];
  if (edgeNone) {
    edgedSides = [];
  } else if (edgeAll || bareSideCount === 4) {
    edgedSides = [...SIDE_ORDER];
  } else if (longMentioned || shortMentioned) {
    // «с одной стороны по длине»: число сказано при слове «сторона».
    const fallback =
      longMentioned !== shortMentioned && bareSideCount > 0 ? bareSideCount : 2;
    edgedSides = normalizeSides([
      ...(longMentioned ? takeSides(LONG_SIDES, longCount || fallback) : []),
      ...(shortMentioned ? takeSides(SHORT_SIDES, shortCount || fallback) : []),
    ]);
  } else if (bareSideCount === 3) {
    edgedSides = ["top", "right", "bottom"];
  } else if (bareSideCount > 0) {
    // «с двух сторон» без уточнения — по длине, как пишут в бланках.
    edgedSides = takeSides(LONG_SIDES, bareSideCount);
  } else if (edgeMentioned) {
    // Просто «с кромкой» — кругом.
    edgedSides = [...SIDE_ORDER];
  }

  // 3. Количество: «две штуки», «эки даана», «количество три».
  let quantity: number | null = null;

  for (let index = 0; index < tokens.length; index += 1) {
    const text = word(index);
    if (!text || used[index]) continue;

    if (QUANTITY_WORD.test(text)) {
      used[index] = true;
      if (isNumber(index - 1) && !used[index - 1]) {
        quantity = numberAt(index - 1);
        used[index - 1] = true;
      } else if (quantity === null && /^(штука|штучка|даана)$/.test(text)) {
        quantity = 1;
      }
    } else if (QUANTITY_LABEL.test(text)) {
      used[index] = true;
      if (isNumber(index + 1) && !used[index + 1]) {
        quantity = numberAt(index + 1);
        used[index + 1] = true;
      }
    } else if (/^(пара|пару)$/.test(text)) {
      used[index] = true;
      quantity = 2;
    }
  }

  // 4. Размеры — первые два свободных числа, третье — количество.
  const free: number[] = [];
  tokens.forEach((token, index) => {
    if (token.type === "number" && !used[index]) free.push(index);
  });

  const sizeIndexes = [labelledLength, labelledWidth].map((labelled) =>
    labelled >= 0 ? labelled : (free.shift() ?? -1),
  );
  const length = sizeIndexes[0] >= 0 ? numberAt(sizeIndexes[0]) : 0;
  const width = sizeIndexes[1] >= 0 ? numberAt(sizeIndexes[1]) : 0;
  if (quantity === null && free.length > 0) quantity = numberAt(free[0]);

  if (!length) return null;

  const firstSize = Math.min(...sizeIndexes.filter((index) => index >= 0));

  // 5. Название — слова до первого размера.
  const titleWords: string[] = [];
  for (let index = 0; index < firstSize; index += 1) {
    const token = tokens[index];
    if (token.type !== "word" || used[index]) continue;
    if (
      FILLER_WORD.test(token.text) ||
      SEPARATOR_WORDS.test(token.text) ||
      NEXT_WORD.test(token.text) ||
      NO_WORD.test(token.text)
    ) {
      continue;
    }
    titleWords.push(token.raw.toLowerCase());
  }
  const title = capitalize(titleWords.join(" ").slice(0, 60));

  const warnings: string[] = [];
  if (!width) {
    warnings.push("Не услышали второй размер");
  }
  for (const size of [length, width]) {
    if (size && (size < MIN_SIZE_MM || size > MAX_SIZE_MM)) {
      warnings.push(`Проверьте размер ${formatSize(size)} мм`);
    }
  }
  const pieces = Math.max(1, Math.round(quantity ?? 1));
  if (pieces > 200) warnings.push(`Проверьте количество: ${pieces} шт.`);

  return {
    title: title || "Деталь",
    autoTitle: !title,
    length: roundSize(length),
    width: roundSize(width),
    quantity: pieces,
    edgedSides,
    heard,
    warnings,
  };
}

function roundSize(value: number) {
  return Math.round(value * 10) / 10;
}

function formatSize(value: number) {
  return String(roundSize(value)).replace(".", ",");
}

/** Режет поток слов на детали. */
function splitSegments(tokens: Token[]): Token[][] {
  const segments: Token[][] = [];
  let current: Token[] = [];
  let sizes = 0;
  let closed = false;

  const flush = () => {
    if (current.some((token) => token.type === "number")) {
      segments.push(current);
    }
    current = [];
    sizes = 0;
    closed = false;
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];

    if (token.type === "break") {
      // Точка после «600 на 400.» не всегда конец детали: «2 шт.» идёт
      // следом. Режем, только если дальше начинается новая пара размеров.
      if (sizes >= 2 && startsNewDetail(tokens, index + 1)) flush();
      continue;
    }

    if (token.type === "word" && NEXT_WORD.test(token.text)) {
      flush();
      continue;
    }

    if (token.type === "number") {
      const next = tokens[index + 1];
      const pairStart =
        token.dative ||
        (next?.type === "word" && SEPARATOR_WORDS.test(next.text));
      // Новая пара «A на B», когда у детали уже есть оба размера.
      if (sizes >= 2 && pairStart) {
        // Название следующей детали сказали перед её размерами.
        const carried: Token[] = [];
        while (closed && current.length > 0) {
          const last = current[current.length - 1];
          if (last.type !== "word" || !isPlainWord(last.text)) break;
          carried.unshift(current.pop() as Token);
        }
        flush();
        current.push(...carried);
      }
      const after = tokens[index + 1];
      const isCount =
        after?.type === "word" &&
        (QUANTITY_WORD.test(after.text) ||
          SIDE_WORD.test(after.text) ||
          LONG_WORD.test(after.text) ||
          SHORT_WORD.test(after.text));
      if (!isCount) sizes += 1;
      if (sizes >= 2) closed = true;
    }

    current.push(token);
  }

  flush();
  return segments;
}

function isPlainWord(text: string) {
  return !(
    FILLER_WORD.test(text) ||
    SEPARATOR_WORDS.test(text) ||
    QUANTITY_WORD.test(text) ||
    QUANTITY_LABEL.test(text) ||
    EDGE_WORD.test(text) ||
    NO_WORD.test(text) ||
    ALL_WORD.test(text) ||
    LONG_WORD.test(text) ||
    SHORT_WORD.test(text) ||
    SIDE_WORD.test(text) ||
    CM_WORD.test(text) ||
    M_WORD.test(text) ||
    MM_WORD.test(text) ||
    /^(надо|нужно|нужна|обе|обеих|оба)$/.test(text)
  );
}

function startsNewDetail(tokens: Token[], from: number) {
  for (let index = from; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type === "break") return false;
    if (token.type === "number") {
      const next = tokens[index + 1];
      return (
        token.dative ||
        (next?.type === "word" && SEPARATOR_WORDS.test(next.text))
      );
    }
    if (!isPlainWord(token.text)) return false;
  }
  return false;
}

function describeTokens(tokens: Token[]) {
  return tokens
    .map((token) =>
      token.type === "number"
        ? formatSize(token.value)
        : token.type === "word"
          ? token.raw
          : "",
    )
    .filter(Boolean)
    .join(" ");
}

/** Распознанная фраза → детали. */
export function parseVoicePhrase(text: string): VoiceParseResult {
  const tokens = tokenize(text);
  const hasNumber = tokens.some((token) => token.type === "number");

  if (!hasNumber) {
    return {
      details: [],
      command: UNDO_PHRASE.test(fold(text)) ? "undo" : null,
    };
  }

  const details: VoiceDetail[] = [];
  const segments = splitSegments(tokens);
  for (const segment of segments) {
    // Одна деталь — показываем фразу как услышали, слово в слово.
    const heard =
      segments.length === 1
        ? text.trim().replace(/\s+/g, " ").slice(0, 160)
        : describeTokens(segment);
    const detail = parseSegment(segment, heard);
    if (detail) details.push(detail);
  }

  return { details, command: null };
}

/** Примеры фраз для подсказки под кнопкой. */
export const VOICE_EXAMPLES: Record<VoiceLanguage, string> = {
  ru: "«Шестьсот на четыреста, две штуки, кромка кругом»",
  ky: "«Алты жүз төрт жүзгө, эки даана, кромка тегерете»",
};
