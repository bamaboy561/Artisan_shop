/* Модель проекта
 P = {name, order, materials:[{id,name,code,t,L,W}], bands:{key:{name,t,w,code}},
      parts:[{id,name,l,w,count,grain,edges:{t,b,l,r},material,holes:[{x,y,d,dp,side}],mill,product}] }
 Размеры деталей хранятся чистовые (с кромкой), как в режиме GibLab cSizeMode=1. */
import { children, child, browserParseXml, escXml } from './xml.js';

/** Читает байты файла в кодировке, указанной в заголовке XML (GibLab пишет windows-1251). */
export function decode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const head = new TextDecoder('ascii').decode(bytes.slice(0, 200));
  const enc = /encoding\s*=\s*["']([^"']+)["']/i.exec(head);
  return new TextDecoder(enc ? enc[1] : 'utf-8').decode(bytes);
}

/** Разбирает программу XNC из GibLab: отверстия и длина фрезеровки. */
export function parseProgram(xml, parseXml = browserParseXml) {
  const holes = [];
  if (!xml) return { holes, mill: 0 };
  const d = parseXml(xml.replace(/null/g, ''));
  if (!d) return { holes, mill: 0 };
  const tools = {};
  for (const t of Array.from(d.getElementsByTagName('tool'))) tools[t.getAttribute('name')] = +t.getAttribute('d');
  let last = {}, mill = 0, px = null, py = null;
  for (const el of children(d.documentElement)) {
    const tag = el.tagName, g = a => (el.hasAttribute(a) ? el.getAttribute(a) : null);
    if (tag === 'bf') {
      last = { x: +(g('x') ?? last.x), y: +(g('y') ?? last.y), dp: +(g('dp') ?? last.dp), name: g('name') ?? last.name };
      holes.push({ x: last.x, y: last.y, dp: last.dp, d: tools[last.name] || 5, side: 'face' });
    } else if (/^b[lrtb]$/.test(tag)) {
      holes.push({ side: tag, d: tools[g('name')] || 8, dp: +g('dp') || 0 });
    } else if (tag === 'ms') { px = +g('x'); py = +g('y'); }
    else if (tag === 'ml' || tag === 'ma') {
      const x = +g('x'), y = +g('y');
      if (px != null && !isNaN(x)) mill += Math.hypot(x - px, y - py);
      px = x; py = y;
    }
  }
  return { holes, mill };
}

/** Разбирает файл .project (GibLab / Базис) в модель P. */
export function parseProject(text, fileName = 'проект', parseXml = browserParseXml) {
  const doc = parseXml(text);
  if (!doc) throw new Error('Файл не похож на проект GibLab: не удалось прочитать XML.');
  const root = doc.documentElement, goods = Object.create(null), ops = Object.create(null);
  if (root.tagName !== 'project') throw new Error('Ожидается файл проекта GibLab.');
  const errors = [], warnings = new Set(), source = new Map(), seen = new Set();
  for (const g of children(root)) {
    const key = g.tagName + ':' + g.getAttribute('id');
    if (['good','operation'].includes(g.tagName) && seen.has(key)) errors.push('Повторный идентификатор ' + key);
    seen.add(key);
    if (g.tagName === 'good') goods[g.getAttribute('id')] = g;
    if (g.tagName === 'operation') ops[g.getAttribute('id')] = g;
  }
  const parts = Object.create(null), products = [];
  for (const g of Object.values(goods)) {
    if (g.getAttribute('typeId') !== 'product') continue;
    products.push({ name: g.getAttribute('name'), order: g.getAttribute('product.order') || '' });
    for (const p of children(g, 'part')) {
      const a = n => p.getAttribute(n);
      const id = a('id');
      if (!id || !Number.isSafeInteger(+id) || source.has(+id)) errors.push('Нет уникального номера детали: ' + (id || '—'));
      source.set(+id, p);
      parts[id] = {
        id: +a('id'), name: a('name') || '', l: 0, w: 0, count: p.hasAttribute('count') ? +a('count') : 1,
        grain: /^(true|1)$/i.test(a('txt')), edges: { t: a('elt') || null, b: a('elb') || null, l: a('ell') || null, r: a('elr') || null },
        product: g.getAttribute('name'), holes: [], mill: 0, material: null, code: a('part.code') || a('code') || '', xnc: [],
      };
    }
  }
  const materials = Object.create(null), bands = {}, results = [];
  for (const op of Object.values(ops)) {
    const type = op.getAttribute('typeId'), mid = child(op, 'material')?.getAttribute('id');
    const ids = children(op, 'part').map(p => p.getAttribute('id'));
    const tool = goods[op.getAttribute('tool1')];
    if (['CS','EL'].includes(type) && !goods[mid]) errors.push('Операция ' + type + ' №' + op.getAttribute('id') + ': не найден материал ' + (mid || '—'));
    if (['CS','XNC'].includes(type)) for (const id of ids) if (!parts[id]) errors.push(type + ': нет детали №' + id);
    if (!['CS','EL','XNC'].includes(type)) warnings.add('Операция ' + type + ' не перенесена. Сверьте с оригиналом.');
    if (type === 'CS' && goods[mid]) {
      if (materials[mid]) errors.push('Несколько операций раскроя для материала №' + mid + '.');
      const g = goods[mid], sheets = children(g,'part').filter(s => !/^(true|1)$/.test(s.getAttribute('waste')));
      const s = sheets[0];
      if (children(g,'part').length > sheets.length) warnings.add('Остатки из файла не добавлены на склад. Проверьте их отдельно.');
      const quantity = (el, fallback) => {
        const value = el?.getAttribute('count') ?? fallback;
        if (value == null) return null;
        if (!Number.isSafeInteger(+value) || +value < 0) errors.push('Материал №' + mid + ': неверное количество листов.');
        return +value;
      };
      const formats = sheets.slice(1).map((el,i) => {
        const l = +el.getAttribute('l'), w = +el.getAttribute('w');
        if (![l,w].every(n => Number.isFinite(n) && n>0)) errors.push('Материал №'+mid+': неверный дополнительный формат.');
        if (['cTrimL','cTrimW','cTrimEL','cTrimEW'].some(a => el.hasAttribute(a) && +el.getAttribute(a)>=0)) warnings.add('Материал №'+mid+': сверьте торцовку дополнительного формата.');
        return { id:i+1, l, w, qty:quantity(el, 1) };
      });
      const params = {}, num = a => (op.hasAttribute(a) ? +op.getAttribute(a) : null);
      params.sizeMode = num('cSizeMode') ?? 1;
      if (!op.hasAttribute('cSizeMode') && ids.length) {
        const allHave = prefix => ids.every(id => {
          const part = source.get(+id);
          return part?.hasAttribute(prefix+'l') && part.hasAttribute(prefix+'w');
        });
        const found = ['', 'd', 'j'].map((prefix,i) => allHave(prefix) ? i : -1).filter(i => i >= 0);
        if (found.length === 1) params.sizeMode = found[0];
        else errors.push('Материал №' + mid + ': уточните режим размеров cSizeMode.');
      }
      if (![0,1,2].includes(params.sizeMode)) errors.push('Неизвестный режим размеров у материала №' + mid);
      if (tool?.hasAttribute('swSawthick')) params.kerf = +tool.getAttribute('swSawthick');
      const saved = a => op.hasAttribute(a) && /^\d+$/.test(op.getAttribute(a)) ? num(a) : null;
      if (ids.length) results.push({ sheets:saved('cMaterialCount'), parts:saved('cPartCount') });
      if (num('cTrimL') != null) params.trimL = num('cTrimL');
      if (num('cTrimW') != null) params.trimW = num('cTrimW');
      for (const axis of ['L','W']) {
        const attr = 'cTrim' + axis;
        if (s?.hasAttribute(attr) && +s.getAttribute(attr) >= 0) params['trim'+axis] = +s.getAttribute(attr);
        const end = 'cTrimE' + axis;
        if ([op,s].some(node => node?.hasAttribute(end) && +node.getAttribute(end) >= 0)) warnings.add('Материал №' + mid + ': проверьте асимметричную торцовку.');
      }
      materials[mid] = { id: mid, name: g.getAttribute('name'), code: g.getAttribute('code') || '', t: +g.getAttribute('t'),
        formats, qty:quantity(s,g.getAttribute('count')), L: +(s || g).getAttribute('l'), W: +(s || g).getAttribute('w'), supplied: g.getAttribute('comment') === 'Привозной', params };
      for (const id of ids) if (parts[id]) {
        if (parts[id].material != null) errors.push('№' + id + ': несколько назначений материала.');
        parts[id].material = mid;
      }
    }
    if (type === 'EL' && goods[mid]) {
      const g = goods[mid];
      bands['@operation#' + op.getAttribute('id')] = { name: g.getAttribute('name'), t: +g.getAttribute('t') || 0,
        sourceQty: g.getAttribute('count'), supplied: g.getAttribute('comment') === 'Привозной',
        joint: +(tool?.getAttribute('elWidthPreJoint') || 0), w: +g.getAttribute('w') || 0, code: g.getAttribute('code') || '' };
    }
    if (type === 'XNC') {
      warnings.add('XNC разобран частично. Сверьте стороны, инструмент и траектории в исходном файле.');
      const pr = parseProgram(op.getAttribute('program'), parseXml);
      const code = op.getAttribute('code') || '';
      ids.forEach(id => { if (parts[id]) { parts[id].holes.push(...pr.holes); parts[id].mill += pr.mill; if (code) parts[id].xnc.push(code); } });
    }
  }
  if (!products.length && !Object.keys(materials).length) errors.push('В файле нет изделий или листовых материалов.');
  for (const m of Object.values(materials)) {
    if (![m.t,m.L,m.W].every(n => Number.isFinite(n) && n > 0)) errors.push(m.name + ': проверьте толщину и размер листа.');
    if (Object.values(m.params).some(n => !Number.isFinite(n) || n < 0)) errors.push(m.name + ': неверные параметры раскроя.');
  }
  for (const b of Object.values(bands)) if (![b.t,b.joint].every(n => Number.isFinite(n) && n >= 0)) errors.push(b.name + ': неверная кромка или прифуговка.');
  for (const p of Object.values(parts)) {
    const el = source.get(p.id), m = materials[p.material], num = '№' + p.id + ' ' + p.name + ': ';
    if (!m) errors.push(num + 'нет листового материала.');
    if (!Number.isSafeInteger(p.count) || p.count < 1) errors.push(num + 'проверьте количество.');
    const mode = m?.params.sizeMode ?? 1;
    const prefix = ['', 'd', 'j'][mode];
    p.l = +el.getAttribute(prefix + 'l'); p.w = +el.getAttribute(prefix + 'w');
    if (![p.l,p.w].every(n => Number.isFinite(n) && n > 0)) errors.push(num + 'нужны размеры ' + prefix + 'l / ' + prefix + 'w.');
    for (const s of 'tblr') {
      if (p.edges[s] && !Object.hasOwn(bands,p.edges[s])) errors.push(num + 'не найдена кромка ' + p.edges[s] + ' (' + ({t:'верх',b:'низ',l:'слева',r:'справа'})[s] + ').');
      if (+el.getAttribute('allowance' + s.toUpperCase())) warnings.add(num + 'припуск на обработку не перенесён.');
      if (el.getAttribute('gr' + s)) warnings.add(num + 'паз не перенесён.');
    }
    if (m && p.l && p.w) {
      const saw = sawSize({ bands }, p, m.params);
      if (!(saw.l > 0 && saw.w > 0)) errors.push(num + 'после вычета кромки размер неположительный.');
      if (['l','w'].some(k => el.hasAttribute('c'+k) && Math.abs(+el.getAttribute('c'+k) - saw[k]) > 0.01)) warnings.add(num + 'пильный размер отличается от cl/cw в файле.');
    }
  }
  if (Object.values(parts).reduce((sum,p) => sum + (p.count > 0 ? p.count : 0), 0) > 10000) errors.push('Свыше 10 000 деталей. Для локального расчёта разделите проект.');
  if (products.length > 1) warnings.add('Несколько изделий. При обратной выгрузке детали объединяются в одно изделие.');
  const pr = products[0];
  return { name: pr ? pr.name : fileName.replace(/\.\w+$/, ''), order: pr ? pr.order : '', date: '', due: '', note: '',
    parts: Object.values(parts), materials: Object.values(materials), bands,
    gibResults: Object.fromEntries(['sheets','parts'].filter(k => results.length && results.every(row => row[k] > 0))
      .map(k => [k, results.reduce((total,row) => total+row[k],0)])),
    importReview: { fileName, errors, warnings: [...warnings] } };
}

/** Новый проект — пустой: ни материалов, ни кромки, ни деталей. */
export function newProject() {
  return { name: 'Новый проект', order: '', date: '', due: '', note: '', materials: [], bands: {}, parts: [] };
}

export const matKey = m => m.name + '|' + m.t;
export const nextId = P => P.parts.reduce((a, p) => Math.max(a, p.id), 0) + 1;
export const partsOf = (P, m) => P.parts.filter(p => p.material === m.id && p.count > 0 && p.l > 0 && p.w > 0);
const bandT = (P, p, s) => P.bands[p.edges[s]]?.t || 0;

/** Пильный размер детали. o.sizeMode: 0 — введён пильный, 1 (по умолчанию) — чистовой с кромкой: минус толщина кромки,
 *  плюс прифуговка на кромкуемых сторонах; 2 — размер после прифуговки: плюс прифуговка.
 *  Длина детали идёт вдоль кромок «верх/низ», ширина — вдоль «лево/право». */
export function sawSize(P, p, o) {
  const j = k => (p.edges[k] ? (P.bands[p.edges[k]]?.joint ?? o.joint ?? 0) : 0);
  const mode = +(o.sizeMode ?? 1);
  if (mode === 0) return { l: p.l, w: p.w }; // введён пильный размер
  if (mode === 2) return { l: +(p.l + j('l') + j('r')).toFixed(2), w: +(p.w + j('t') + j('b')).toFixed(2) }; // размер после прифуговки
  return {
    l: +(p.l - bandT(P, p, 'l') - bandT(P, p, 'r') + j('l') + j('r')).toFixed(2),
    w: +(p.w - bandT(P, p, 't') - bandT(P, p, 'b') + j('t') + j('b')).toFixed(2),
  };
}

/** Вставка строк из Excel (через Tab): Длина, Ширина, Кол-во, Текстура, Кромка верх/низ/лево/право, Наименование.
 *  Кромка: пусто/0 — нет, 1 — первая кромка проекта, иначе имя кромки (новая создаётся). Возвращает число добавленных строк. */
export function pasteRows(P, text, mat) {
  let n = 0;
  const bandByName = Object.fromEntries(Object.entries(P.bands).map(([k, b]) => [b.name.toLowerCase(), k]));
  const firstBand = Object.keys(P.bands)[0];
  const num = v => parseFloat(String(v ?? '').replace(',', '.'));
  const edge = v => {
    v = (v || '').trim();
    if (!v || v === '0') return null;
    if (v === '1') return firstBand || null;
    const k = bandByName[v.toLowerCase()];
    if (k) return k;
    let i = Object.keys(P.bands).length + 1; while (P.bands['b' + i]) i++;
    const nk = 'b' + i;
    P.bands[nk] = { name: v, t: /(^|\D)2(\D|$)/.test(v) ? 2 : 0.4, w: 19, code: '' };
    bandByName[v.toLowerCase()] = nk;
    return nk;
  };
  for (const line of text.split(/\r?\n/)) {
    const c = line.split('\t');
    if (c.length < 2) continue;
    const l = num(c[0]), w = num(c[1]);
    if (!(l > 0 && w > 0)) continue;
    P.parts.push({ id: nextId(P), name: (c[8] || '').trim() || 'Деталь', l, w, count: parseInt(c[2]) || 1,
      grain: !/^(0|нет|no|false)$/i.test((c[3] || '1').trim()),
      edges: { t: edge(c[4]), b: edge(c[5]), l: edge(c[6]), r: edge(c[7]) }, material: mat, holes: [], mill: 0, product: (c[9] || '').trim() });
    n++;
  }
  return n;
}

/** Экспорт в формат .project, который открывает GibLab. */
export function toProjectXml(P, o, optsFor = m => ({ ...o, ...m.params })) {
  const X = escXml; let id = 1; const out = [], ops = [], bandOp = {}; let opId = 1;
  Object.keys(P.bands).forEach(k => (bandOp[k] = opId++));
  const dimensions = p => {
    const m = P.materials.find(x => x.id === p.material);
    const prefix = ['', 'd', 'j'][+(m ? optsFor(m).sizeMode ?? 1 : 1)];
    return prefix + 'l="' + p.l + '" ' + prefix + 'w="' + p.w + '"';
  };
  const partsXml = P.parts.map(p => `<part id="${p.id}" name="${X(p.name)}" ${dimensions(p)} count="${p.count}" txt="${p.grain}"${
    ['t', 'b', 'l', 'r'].map(s => (p.edges[s] ? ` el${s}="@operation#${bandOp[p.edges[s]]}"` : '')).join('')}/>`).join('');
  out.push(`<good typeId="product" id="${10000 + id++}" count="1" name="${X(P.name)}" product.order="${X(P.order)}">${partsXml}</good>`);
  P.materials.forEach(m => {
    const tId = 10000 + id++, mId = 10000 + id++, sId = 10000 + id++;
    const mo = optsFor(m);
    out.push(`<good typeId="tool.cutting" id="${tId}" swSawthick="${mo.kerf}"/>`);
    const extra = (m.formats || []).map(f => '<part id="' + (10000 + id++) + '" count="' + f.qty + '" l="' + f.l + '" w="' + f.w + '"/>').join('');
    out.push(`<good typeId="sheet" id="${mId}" t="${m.t}" name="${X(m.name)}" code="${X(m.code)}"${m.supplied ? ' comment="Привозной"' : ''}><part id="${sId}" count="${m.qty ?? 10000}" l="${m.L}" w="${m.W}"/>${extra}</good>`);
    ops.push(`<operation typeId="CS" id="${opId++}" tool1="${tId}" cSizeMode="${mo.sizeMode ?? 1}" cTrimL="${mo.trimL ?? mo.trim}" cTrimW="${mo.trimW ?? mo.trim}"><material id="${mId}"/>${
      partsOf(P, m).map(p => `<part id="${p.id}"/>`).join('')}</operation>`);
  });
  Object.entries(P.bands).forEach(([k, b]) => {
    const tId = 10000 + id++, bId = 10000 + id++;
    out.push(`<good typeId="tool.edgeline" elWidthPreJoint="${b.joint ?? o.joint ?? 0}" id="${tId}"/>`);
    out.push(`<good typeId="band" id="${bId}"${b.supplied ? ' comment="Привозной"' : ''} t="${b.t}" w="${b.w}" name="${X(b.name)}" code="${X(b.code)}"/>`);
    ops.unshift(`<operation typeId="EL" id="${bandOp[k]}" tool1="${tId}"><material id="${bId}"/>${
      P.parts.filter(p => Object.values(p.edges).includes(k)).map(p => `<part id="${p.id}"/>`).join('')}</operation>`);
  });
  return `<?xml version="1.0" encoding="utf-8"?><project version="1" currency="сом">\n${out.join('\n')}\n${ops.join('\n')}\n</project>`;
}

/** Список деталей для Excel, разделитель «;». */
export function toCsv(P, o) {
  const head = '№;Наименование;Материал;Длина;Ширина;Кол-во;Текстура;Кромка верх;низ;лево;право;Пильная длина;Пильная ширина';
  return [head].concat(P.parts.map(p => {
    const m = P.materials.find(x => x.id === p.material), s = sawSize(P, p, { ...o, ...m?.params });
    return [p.id, p.name, m ? m.name : '', p.l, p.w, p.count, p.grain ? 1 : 0,
      ...['t', 'b', 'l', 'r'].map(k => P.bands[p.edges[k]]?.name || ''), s.l, s.w].join(';');
  })).join('\n');
}
