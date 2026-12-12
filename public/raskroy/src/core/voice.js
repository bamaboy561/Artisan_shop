/* Диктовка деталей: разбор русской речи (или текста из сообщения) в строки деталей.
   «Боковина семьсот двадцать на пятьсот шестьдесят две штуки кромка по длинной стороне.
    Полка 564 на 500 3 шт кромка по кругу без текстуры» → две детали.
   Числа можно говорить словами или цифрами, размеры через «на», «x», «×». */

const UNITS = { ноль: 0, один: 1, одна: 1, одну: 1, одно: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9 };
const TEENS = { десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19 };
const TENS = { двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90 };
const HUNDREDS = { сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900 };
// Кыргызский: «жети жүз» = 700 (жүз умножает), «миң» = тысяча, «эки даана» = 2 штуки.
const KY_UNITS = { бир: 1, эки: 2, үч: 3, төрт: 4, беш: 5, алты: 6, жети: 7, сегиз: 8, тогуз: 9 };
const KY_TENS = { он: 10, жыйырма: 20, отуз: 30, кырк: 40, элүү: 50, алтымыш: 60, жетимиш: 70, сексен: 80, токсон: 90 };
const DATIVE = /^(га|ка|ге|ке|го|ко|гө|кө|а|е|ө|о)$/; // «жети жүзгө беш жүз» — «семьсот на пятьсот»
const FEM = new Set(['одна', 'одну', 'две']); // «четыреста две штуки»: «две» относится к штукам, а не к размеру
const SIZE_SEP = new Set(['на', 'x', 'х', 'by', 'умножить', 'га', 'ка', 'ге', 'ке', 'го', 'ко', 'гө', 'кө']);
const NEXT = new Set(['следующая', 'следующий', 'следующее', 'следующую', 'дальше', 'далее', 'потом', 'затем', 'деталь', 'детали', 'новая']);
const FILLER = new Set(['и', 'в', 'с', 'со', 'по', 'а', 'ну', 'еще', 'также', 'тоже', 'пожалуйста', 'размер', 'размером', 'размеры', 'это', 'вот', 'так', 'значит', 'добавь', 'добавить', 'запиши', 'записать', 'нужно', 'надо', 'нужна', 'нужен', 'нужны', 'из', 'от', 'для', 'мм', 'миллиметров', 'миллиметра', 'миллиметр', 'жана', 'менен', 'дагы', 'керек', 'бол', 'болсун', 'өлчөмү']);
const isCount = w => /^(шт|штук|штуки|штука|штучки|штучек|экземпляр|экземпляра|экземпляров|комплект|комплекта|комплектов|детали|деталей|даана|дана)$/.test(w);
const isEdge = w => /^(кромк|кант|облиц|обклей|оклей)/.test(w);
const isNoEdge = w => /^кромк\S*сыз$/.test(w); // «кромкасыз» — без кромки
const EDGE_WORD = /^(по|с|со|на|все|всем|всех|всей|стороны|сторон|сторонам|сторона|стороне|сторону|кругу|круг|кругом|вкруговую|периметру|периметр|периметра|длин\S*|коротк\S*|ширин\S*|торц\S*|одн\S*|две|двум|двух|обе|обеим|обеих|три|трем|трех|четыр\S*|верх\S*|сверху|низ\S*|снизу|лев\S*|слева|прав\S*|справа|и|плюс|тонк\S*|толст\S*|мм|миллиметр\S*|пвх|абс|abs|pvc|узун\S*|кыска\S*|тарап\S*|тараб\S*|тегерет\S*|айлан\S*|жаг\S*|жак|жана|бардык\S*|ичке|калың)$/;
const BAND_T = new Set([0.4, 0.45, 0.5, 0.6, 0.8, 1, 1.5, 2, 3]);

function kyNum(t) {
  if (t === 'жүз' || KY_UNITS[t] != null || KY_TENS[t] != null) return { word: t, dat: false };
  const m = t.match(/^(.+?)(га|ка|ге|ке|го|ко|гө|кө|а|е|ө|о)$/);
  if (!m) return null;
  for (const w of [m[1], m[1] + m[2][0]]) if (w === 'жүз' || KY_UNITS[w] != null || KY_TENS[w] != null) return { word: w, dat: true };
  // «жетиге» → жети+ге, «элүүгө» → элүү+гө, «бешке» → беш+ке; «жыйырмага» → жыйырма+га
  return null;
}

/** Текст → токены: { n } число, { w } слово, { sep } конец детали. Числа словами уже собраны в цифры. */
export function tokenize(text) {
  let s = String(text || '').toLowerCase().replace(/ё/g, 'е');
  s = s.replace(/(\d)\s*[x×х*]\s*(?=\d)/g, '$1 на ').replace(/(\d)-?(га|ка|ге|ке|го|ко|гө|кө)(?![а-яңөү])/g, '$1 на ').replace(/(\d)\s*(шт|мм|см)\b/g, '$1 $2');
  const raw = s.match(/\d+(?:[.,]\d+)?|[a-zа-яңөү]+|[.;!?\n]/g) || [];
  const out = [];
  let g = null; // собираемое число словами: { v, th, lvl }
  const flush = () => { if (g) { out.push({ n: g.th + g.v }); g = null; } };
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (/^[.;!?\n]$/.test(t)) { flush(); out.push({ sep: true }); continue; }
    if (/^\d/.test(t)) {
      const v = parseFloat(t.replace(',', '.'));
      if (g && g.th && !g.v && v < 1000) { g.v = v; flush(); continue; } // «2 тысячи 700»
      flush(); g = { v, th: 0, lvl: 1e9, digit: true }; continue;
    }
    if (t === 'ноль' && UNITS[raw[i + 1]] != null && !g) { flush(); out.push({ n: +('0.' + UNITS[raw[i + 1]]) }); i++; continue; } // «ноль четыре» = 0,4
    if (t === 'полторы' || t === 'полтора') { flush(); g = { v: 1.5, th: 0, lvl: 1 }; continue; }
    if (/^тысяч/.test(t)) { if (g && !g.th) { g.th = (g.v || 1) * 1000; g.v = 0; g.lvl = 1000; } else { flush(); g = { v: 0, th: 1000, lvl: 1000 }; } continue; }
    if (/^миң/.test(t)) { if (g && !g.th) { g.th = (g.v || 1) * 1000; g.v = 0; g.lvl = 1000; } else { flush(); g = { v: 0, th: 1000, lvl: 1000 }; } continue; }
    // кыргызское число, возможно с окончанием «-га/-гө»: «жүзгө» = «сто на»
    const ky = kyNum(t);
    if (ky) {
      const { word, dat } = ky;
      if (word === 'жүз') {
        if (g && !g.digit && g.lvl === 1 && g.v % 100 < 10 && g.v % 100 > 0) { g.v = g.v - (g.v % 100) + (g.v % 100) * 100; g.lvl = 100; }
        else if (g && !g.digit && g.lvl > 100) { g.v += 100; g.lvl = 100; }
        else { flush(); g = { v: 100, th: 0, lvl: 100 }; }
      } else {
        const v = KY_UNITS[word] ?? KY_TENS[word], lvl = KY_TENS[word] != null ? 10 : 1;
        if (g && !g.digit && lvl < g.lvl) { g.v += v; g.lvl = lvl; } else { flush(); g = { v, th: 0, lvl }; }
      }
      if (dat) { flush(); out.push({ w: 'на' }); }
      continue;
    }
    if (g && DATIVE.test(t) && t.length <= 2) { flush(); out.push({ w: 'на' }); continue; } // «700 гө»
    const val = HUNDREDS[t] ?? TENS[t] ?? TEENS[t] ?? UNITS[t];
    if (val == null) { flush(); out.push({ w: t }); continue; }
    const lvl = HUNDREDS[t] != null ? 100 : TENS[t] != null || TEENS[t] != null ? 10 : 1;
    if (g && !g.digit && lvl < g.lvl && !(FEM.has(t) && g.v) && !(TEENS[t] != null && g.lvl <= 10)) { g.v += val; g.lvl = TEENS[t] != null ? 1 : lvl; continue; }
    flush(); g = { v: val, th: 0, lvl: TEENS[t] != null ? 1 : lvl };
  }
  flush();
  // Единицы: сантиметры и метры переводим в миллиметры, «мм» просто убираем позже как лишнее слово.
  for (let i = 1; i < out.length; i++) {
    const w = out[i].w, p = out[i - 1];
    if (p.n == null || !w) continue;
    if (/^(см|сантиметр\S*)$/.test(w)) { p.n = +(p.n * 10).toFixed(1); out.splice(i--, 1); }
    else if (/^(м|метр|метра|метров)$/.test(w)) { p.n = +(p.n * 1000).toFixed(1); out.splice(i--, 1); }
  }
  return out;
}

/** Где в токенах размеры: «N на M» (и «на T» — толщина), «длина N ширина M». */
function findPairs(toks) {
  const pairs = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i];
    if (a.n != null && SIZE_SEP.has(toks[i + 1]?.w) && toks[i + 2]?.n != null) {
      const p = { start: i, end: i + 3, l: a.n, w: toks[i + 2].n };
      if (SIZE_SEP.has(toks[i + 3]?.w) && toks[i + 4]?.n != null && toks[i + 4].n <= 60) { p.t = toks[i + 4].n; p.end = i + 5; }
      pairs.push(p); i = p.end - 1; continue;
    }
    const lw = /^длин(а|ой|у)$/.test(a.w || ''), ww = /^ширин(а|ой|у)$/.test(a.w || '');
    if ((lw || ww) && toks[i + 1]?.n != null) {
      let j = i + 2; while (toks[j]?.w && FILLER.has(toks[j].w)) j++;
      const b = toks[j]?.w || '', other = lw ? /^ширин(а|ой|у)$/.test(b) : /^длин(а|ой|у)$/.test(b);
      if (other && toks[j + 1]?.n != null) { const x = toks[i + 1].n, y = toks[j + 1].n; pairs.push({ start: i, end: j + 2, l: lw ? x : y, w: lw ? y : x }); i = j + 1; }
    }
  }
  return pairs;
}

/** Кромка из слов после «кромка»: стороны 'tblr' (длина детали идёт вдоль верх/низ) и толщина, если сказана. */
function edgeSides(words, nums) {
  const set = new Set(); let q = 0, any = false;
  for (const w of words) {
    if (/^одн/.test(w) || w === '#1') { q = 1; continue; }
    if (w === '#2') { q = 2; continue; }
    if (/^(две|двум|двух|обе|обеим|обеих)$/.test(w)) { q = 2; continue; }
    if (/^(кругу|круг|кругом|вкруговую|периметр|периметру|периметра|все|всем|всех|всей)$/.test(w) || /^(четыр|тегерет|айлан|бардык)/.test(w) || w === '#4') { 'tblr'.split('').forEach(s => set.add(s)); any = true; }
    else if (/^(три|трем|трех)$/.test(w) || w === '#3') { 'tbl'.split('').forEach(s => set.add(s)); any = true; }
    else if (/^(длин|узун)/.test(w)) { set.add('t'); if (q !== 1) set.add('b'); q = 0; any = true; }
    else if (/^(коротк|ширин|торц|кыска)/.test(w)) { set.add('l'); if (q !== 1) set.add('r'); q = 0; any = true; }
    else if (/^(верх|сверху)/.test(w)) { set.add('t'); any = true; }
    else if (/^(низ|снизу)/.test(w)) { set.add('b'); any = true; }
    else if (/^(лев|слева)/.test(w)) { set.add('l'); any = true; }
    else if (/^(прав|справа)/.test(w)) { set.add('r'); any = true; }
  }
  let guess = '';
  if (!any && q === 1) { set.add('t'); guess = '«с одной стороны» понято как одна длинная сторона'; }
  else if (!any && q === 2) { set.add('t'); set.add('b'); guess = '«с двух сторон» понято как две длинные стороны'; }
  else if (!any) 'tblr'.split('').forEach(s => set.add(s)); // просто «кромка» — по кругу
  let t;
  for (const n of nums) if (BAND_T.has(n)) t = n;
  if (t == null && words.some(w => /^(тонк|ичке)/.test(w))) t = 0.4;
  if (t == null && words.some(w => /^(толст|калың)/.test(w))) t = 2;
  return { sides: 'tblr'.split('').filter(s => set.has(s)).join(''), t, guess };
}

/** Разбор атрибутов одного куска текста. Возвращает найденное и «непонятные» слова с местом в куске. */
function scanAttrs(toks, afterPair) {
  const a = {}, unknown = []; let lastAttr = -1;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], next = toks[i + 1];
    if (t.n != null && isCount(next?.w || '')) { a.count = t.n; lastAttr = ++i; continue; }
    if (/^(количеств|кол|саны|санын)$|^количеств/.test(t.w || '')) { let j = i + 1; while (toks[j]?.w && FILLER.has(toks[j].w)) j++; if (toks[j]?.n != null) { a.count = toks[j].n; i = j; if (isCount(toks[i + 1]?.w || '')) i++; lastAttr = i; continue; } }
    if (/^(пара|пару)$/.test(t.w || '') && !a.count) { a.count = 2; lastAttr = i; continue; }
    if (t.n != null && i === 0 && afterPair && a.count == null && !isCount(next?.w || '')) { a.count = t.n; lastAttr = i; continue; }
    if (t.w === 'без' && isEdge(next?.w || '')) { a.sides = ''; lastAttr = ++i; continue; }
    if (isNoEdge(t.w || '')) { a.sides = ''; lastAttr = i; continue; }
    if (isEdge(t.w || '')) {
      const words = [], nums = []; let j = i + 1;
      // слова стороны могут идти и перед «кромка»: «по длинной стороне кромка»
      for (let pos = i - 1; pos >= 0; pos--) {
        if (toks[pos].w && FILLER.has(toks[pos].w)) continue;
        const u = unknown[unknown.length - 1];
        if (u && u.i === pos && u.w && EDGE_WORD.test(u.w)) words.unshift(unknown.pop().w); else break;
      }
      const SIDE = /^(длин|коротк|ширин|торц|сторон|узун|кыска|тарап|тараб|жаг)/;
      while (j < toks.length && (toks[j].w ? EDGE_WORD.test(toks[j].w) : toks[j].n != null && (BAND_T.has(toks[j].n) || [3, 4].includes(toks[j].n)) && !isCount(toks[j + 1]?.w || ''))) {
        // «две длинные», «эки узун тарабы», «үч тарабы» — это стороны, а не толщина кромки
        if (toks[j].w) words.push(toks[j].w); else if ([1, 2, 3, 4].includes(toks[j].n) && SIDE.test(toks[j + 1]?.w || '')) words.push('#' + toks[j].n); else nums.push(toks[j].n);
        j++;
      }
      const e = edgeSides(words, nums); a.sides = (a.sides || '') + e.sides; if (e.t != null) a.bandT = e.t; if (e.guess) a.edgeGuess = e.guess;
      a.sides = [...new Set(a.sides)].sort((x, y) => 'tblr'.indexOf(x) - 'tblr'.indexOf(y)).join('');
      i = j - 1; lastAttr = i; continue;
    }
    if (/^(текстур|волокн|рисун)/.test(t.w || '')) {
      if (/сыз$/.test(t.w)) a.grain = false; // «текстурасыз»
      else if (toks[i - 1]?.w === 'без') { a.grain = false; unknown.splice(unknown.findIndex(u => u.i === i - 1), 1); }
      else if (next?.w === 'не' || next?.w === 'нет') { a.grain = false; i++; if (/^(важн|нужн|имеет|значен)/.test(toks[i + 1]?.w || '')) i++; }
      else a.grain = true;
      lastAttr = i; continue;
    }
    if (/^(вращ|поворач|крут)/.test(t.w || '') && /^(можно|разрешено|разрешить)$/.test(toks[i - 1]?.w || '')) { a.grain = false; unknown.pop(); lastAttr = i; continue; }
    if (t.w && FILLER.has(t.w) && t.w !== 'без') continue;
    unknown.push({ i, w: t.w, n: t.n });
  }
  return { a, unknown, lastAttr };
}

const stem = w => w.replace(/^лдсп$/, 'дсп').slice(0, 3);
/** Материал по словам: «ДСП белое 16» → материал заказа с этими словами в названии и толщиной. */
function matchMaterial(unknown, materials) {
  if (!materials?.length) return null;
  const words = unknown.filter(u => u.w && u.w.length >= 2).map(u => u.w), nums = unknown.filter(u => u.n != null).map(u => u.n);
  let best = null, tie = false;
  for (const m of materials) {
    const ms = new Set(String(m.name).toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я]{2,}/g)?.map(stem) || []);
    const hit = words.filter(w => ms.has(stem(w)));
    const tHit = nums.includes(+m.t);
    const score = hit.length + (tHit ? 1 : 0);
    if (score < 2 || !hit.length) continue;
    if (!best || score > best.score) { best = { m, score, hit, tHit }; tie = false; } else if (score === best.score) tie = true;
  }
  return best && !tie ? best : null;
}

/** Разбор диктовки. opts.materials — материалы заказа [{id,name,t}] для «ДСП белое 16».
 *  Возвращает [{ l, w, count, name, grain?, sides?, bandT?, material?, text, warn: [] }]. */
export function parseDictation(text, opts = {}) {
  const toks = tokenize(text), pairs = findPairs(toks), items = [];
  if (!pairs.length) return items;
  const chunk = (a, b) => toks.slice(a, b);
  const words = arr => arr.map(t => t.w ?? (t.n != null ? String(t.n) : '.')).join(' ');
  // Куски: перед первым размером (название первой детали), между размерами, после последнего.
  const pre = [chunk(0, pairs[0].start)], post = [];
  pairs.forEach((p, k) => { post.push(chunk(p.end, k + 1 < pairs.length ? pairs[k + 1].start : toks.length)); pre.push([]); });
  // Кусок между размерами делим: до последнего разделителя (точка, пауза, «следующая») — текущей детали, после — следующей.
  // Без разделителя непонятные слова после последнего признака считаем названием следующей детали.
  // Если перед первым размером слов нет, название говорят после размера: «720 на 560 боковина».
  const namesAfter = !pre[0].some(t => t.w && !FILLER.has(t.w) && !NEXT.has(t.w));
  for (let k = 0; k < pairs.length; k++) {
    const g = post[k], last = k === pairs.length - 1;
    if (last) continue;
    const sep = g.findLastIndex((t, j) => t.sep || (NEXT.has(t.w) && !(isCount(t.w) && g[j - 1]?.n != null)));
    if (sep >= 0) { pre[k + 1] = g.slice(sep + 1).filter(t => !t.sep && !NEXT.has(t.w)); post[k] = g.slice(0, sep); continue; }
    if (namesAfter) continue;
    const { lastAttr } = scanAttrs(g, true);
    const tail = g.slice(lastAttr + 1);
    if (tail.length && tail.every(t => t.w)) { pre[k + 1] = tail; post[k] = g.slice(0, lastAttr + 1); }
  }
  pairs.forEach((p, k) => {
    const before = pre[k].filter((t, j, arr) => !t.sep && !(NEXT.has(t.w) && !(isCount(t.w) && arr[j - 1]?.n != null))), after = post[k].filter(t => !t.sep);
    const sb = scanAttrs(before, false), sa = scanAttrs(after, true);
    const a = { ...sb.a, ...sa.a };
    if (sb.a.sides != null && sa.a.sides != null) a.sides = [...new Set(sb.a.sides + sa.a.sides)].join('');
    const it = { l: p.l, w: p.w, count: 1, name: '', text: words([...before, ...chunk(p.start, p.end), ...after]), warn: [] };
    if (p.t) it.t = p.t;
    if (a.count != null) it.count = a.count;
    else if (isCount(toks[p.end]?.w || '') && p.w >= 100) { // «700 на 402 штуки» — распознавание слило «400» и «две»
      const r = p.w % 100 > 0 && p.w % 100 < 20 ? p.w % 100 : p.w % 10;
      if (r > 0 && p.w - r >= 100) { it.w = p.w - r; it.count = r; it.warn.push(`проверьте: «${p.w} штук» понято как ширина ${it.w}, ${r} шт`); }
    }
    if (a.sides != null) it.sides = a.sides;
    if (a.bandT != null) it.bandT = a.bandT;
    if (a.edgeGuess) it.warn.push('проверьте кромку: ' + a.edgeGuess);
    if (a.grain != null) it.grain = a.grain;
    const unknown = [...sb.unknown, ...sa.unknown];
    const mm = matchMaterial(unknown.concat(p.t ? [{ n: p.t }] : []), opts.materials);
    let rest = unknown;
    if (mm) { it.material = mm.m.id; rest = unknown.filter(u => !(u.w && mm.hit.includes(u.w)) && !(mm.tHit && u.n === +mm.m.t)); }
    const nameW = rest.filter(u => u.w && !isCount(u.w) && u.w !== 'без').map(u => u.w), extraN = rest.filter(u => u.n != null).map(u => u.n);
    if (nameW.length) it.name = nameW.join(' ').replace(/^./, c => c.toUpperCase());
    if (extraN.length) it.warn.push('не понято число: ' + extraN.join(', '));
    if (!(it.count >= 1) || it.count !== Math.round(it.count)) { it.warn.push('количество ' + it.count + ' заменено на 1'); it.count = 1; }
    if (it.count > 500) it.warn.push('очень много штук: ' + it.count);
    if (it.l < 20 || it.w < 20) it.warn.push('очень маленький размер');
    if (it.l > 5000 || it.w > 5000) it.warn.push('размер больше 5 метров');
    items.push(it);
  });
  return items;
}

/** Кромка проекта для диктовки: нужной толщины, иначе выбранная по умолчанию, иначе первая. */
export function pickBand(bands, t, fallback) {
  const keys = Object.keys(bands || {});
  if (t != null) { const k = keys.find(k => +bands[k].t === +t); if (k) return k; }
  return fallback && bands[fallback] ? fallback : keys[0] || null;
}

/** Строки диктовки → детали проекта. def: { material, band, grain }. */
export function dictationParts(P, items, def) {
  let id = P.parts.reduce((a, p) => Math.max(a, p.id), 0);
  return items.map(it => {
    const k = it.sides ? pickBand(P.bands, it.bandT, def.band) : null;
    const e = s => (k && it.sides?.includes(s) ? k : null);
    return { id: ++id, name: it.name || 'Деталь', l: it.l, w: it.w, count: it.count, grain: it.grain ?? def.grain ?? true,
      edges: { t: e('t'), b: e('b'), l: e('l'), r: e('r') }, material: it.material || def.material, holes: [], mill: 0, product: '' };
  });
}
