async function startStudio() {
  const response = await fetch("/api/interiors");
  if (!response.ok) throw Error();
  const { products, rates } = await response.json();
  const refs = {
      430: {
        name: "S01 Бежевый галечный Е1",
        c: "ldsp",
        cat: "ЛДСП",
        images: ["p43"],
      },
      604: {
        name: "S01 Зеленый еловый Е1",
        c: "ldsp",
        cat: "ЛДСП",
        images: ["p37"],
      },
      1099: {
        name: "Мрамор Тартуфо 1099",
        c: "stoleshnicy",
        cat: "Столешницы",
        images: ["p2092"],
      },
      3011: {
        name: "SUPRA MAT LONDON BLUES (Лондон голубой)One",
        c: "mdf",
        cat: "МДФ",
        images: [
          "/design-preview/product-1-0.webp",
          "/design-preview/product-1-1.webp",
        ],
      },
      4876: {
        name: "Сентиментальный мрамор 4876",
        c: "stoleshnicy",
        cat: "Столешницы",
        images: ["p253"],
      },
      60724: {
        name: "Мрамор Фьорентино 60724",
        c: "stoleshnicy",
        cat: "Столешницы",
        images: ["p1097"],
      },
      3017502: {
        name: "Terras Трёхсторонняя многофункциональная выдвижная корзина на 750мм",
        c: "organizaciya-kuhni",
        cat: "Организация кухни",
        images: [
          "/design-preview/product-14-0.webp",
          "/design-preview/product-14-1.webp",
        ],
      },
      3186016: {
        name: "Внутренняя выдвижная корзина под лоток для столовых приборов 600 мм",
        c: "organizaciya-kuhni",
        cat: "Организация кухни",
        images: ["p559"],
      },
      7036501: {
        name: "Направляющие Nuomi MEHR скрытого монтажа, 30 кг, 500 мм, полного выдвижения с доводчиком",
        c: "furnitura",
        cat: "Фурнитура",
        images: ["p109"],
      },
      9073662: {
        name: "Петля Sensys 8675, угол 110°, чашка TH52, D35, накладная навеска (B 12,5), никелированная",
        c: "furnitura",
        cat: "Фурнитура",
        images: [],
      },
      9073663: {
        name: "Петля Sensys 8675, угол 110°, чашка TH52, D35, навеска на среднюю стенку (B 3), никелированная",
        c: "furnitura",
        cat: "Фурнитура",
        images: ["/design-preview/product-11-0.webp"],
      },
      12823003: {
        name: "Аллюминевый LED профиль наклонный 3000K 10*10",
        c: "osveschenie",
        cat: "Освещение",
        images: ["p132"],
      },
      12843003: {
        name: "Встраиваемый световой профиль (фланцевый рассеиватель), 3000K",
        c: "osveschenie",
        cat: "Освещение",
        images: ["p131"],
      },
      "1086OW": {
        name: "Дуб Коми 2.75*1.83",
        c: "ldsp",
        cat: "ЛДСП",
        images: [
          "/design-preview/product-4-0.webp",
          "/design-preview/product-4-1.webp",
        ],
      },
      "EKS.2075.064.B00138": {
        name: "COSTA AKS:064MM РУЧКА СУСАЛЬНОЕ ЗОЛОТО",
        c: "ruchki",
        cat: "Ручки",
        images: ["p40"],
      },
      "EKS.2090.200.T00601": {
        name: "DOLCE 200MM РУЧКА ПОЛНАЯ ЗОЛОТАЯ ФОЛЬГА",
        c: "ruchki",
        cat: "Ручки",
        images: ["p42"],
      },
      "326S01": {
        name: "S01 Бежевый кашемировый E1",
        c: "ldsp",
        cat: "ЛДСП",
        images: [
          "/design-preview/product-8-0.webp",
          "/design-preview/product-8-1.webp",
        ],
      },
      ALBEROMDFBISKVIT: {
        name: "Бисквит",
        c: "mdf",
        cat: "МДФ",
        images: ["p52"],
      },
      "4081OW": {
        name: "Дуб Делано серый 2.75*1.83",
        c: "ldsp",
        cat: "ЛДСП",
        images: [
          "/design-preview/product-5-0.webp",
          "/design-preview/product-5-1.webp",
        ],
      },
      "8132H": {
        name: "HPL Compact  Fornoli PF+ 12 1320 (Лист 4200)",
        c: "hpl-compact-plita",
        cat: "HPL  Compact Плита",
        images: ["/design-preview/product-9-1.webp"],
      },
      "8053C": {
        name: "HPL  8053 Compact Mystic Marble SPA 12 1320 (Лист 3050)",
        c: "hpl-compact-plita",
        cat: "HPL  Compact Плита",
        images: [
          "/design-preview/product-10-0.webp",
          "/design-preview/product-10-1.webp",
        ],
      },
      "EKS.2170.016.080.B00138": {
        name: "HAWAİİ AKS:016MM РУЧКА СУСАЛЬНОЕ ЗОЛОТО",
        c: "ruchki",
        cat: "Ручки",
        images: ["p84"],
      },
      ALBEROMDFPANNAKOTT: {
        name: "Панна-Котта",
        c: "mdf",
        cat: "МДФ",
        images: ["p90"],
      },
      "1860SE": {
        name: "Дуб Вотан 2.75*1.83",
        c: "ldsp",
        cat: "ЛДСП",
        images: ["p92"],
      },
      "171VL": {
        name: "Серый темный 2.75*1.83",
        c: "ldsp",
        cat: "ЛДСП",
        images: [
          "/design-preview/product-6-0.webp",
          "/design-preview/product-6-1.webp",
        ],
      },
      "EKS.2300.192.B00104": {
        name: "KÖPRÜ AKS:192MM РУЧКА ЧЕРНЫЙ МАТОВЫЙ",
        c: "ruchki",
        cat: "Ручки",
        images: ["p140"],
      },
      ALBEROMDFOREHOGAYO: {
        name: "Орех Огайо",
        c: "mdf",
        cat: "МДФ",
        images: ["p202"],
      },
      "3056002H": {
        name: "Выдвижной ящик Nuomi  алюминиевый для посуды и приборов, направляющие с доводчиком 600 мм",
        c: "organizaciya-kuhni",
        cat: "Организация кухни",
        images: ["p359"],
      },
      "3016D": {
        name: "SUPRA MAT PEMBE PAPATYA (Розовая ромашка)Double",
        c: "mdf",
        cat: "МДФ",
        images: [
          "/design-preview/product-3-0.webp",
          "/design-preview/product-3-1.webp",
        ],
      },
      "3027D": {
        name: "SUPRA MAT FOREST GREEN (Зеленый лес)Double",
        c: "mdf",
        cat: "МДФ",
        images: [
          "/design-preview/product-0-0.webp",
          "/design-preview/product-0-1.webp",
        ],
      },
    },
    assets = {
      main: "/interiors/0.webp",
      insert: "/interiors/1.webp",
      "/design-preview/product-14-0.webp": "/interiors/2.webp",
      "/design-preview/product-14-1.webp": "/interiors/3.webp",
      "/design-preview/product-4-0.webp": "/interiors/4.webp",
      "/design-preview/product-4-1.webp": "/interiors/5.webp",
      p37: "/interiors/6.webp",
      p40: "/interiors/7.webp",
      p42: "/interiors/8.webp",
      p43: "/interiors/9.webp",
      "/design-preview/product-8-0.webp": "/interiors/10.webp",
      "/design-preview/product-8-1.webp": "/interiors/11.webp",
      p52: "/interiors/12.webp",
      "/design-preview/product-5-0.webp": "/interiors/13.webp",
      "/design-preview/product-5-1.webp": "/interiors/14.webp",
      "/design-preview/product-9-1.webp": "/interiors/15.webp",
      "/design-preview/product-10-0.webp": "/interiors/16.webp",
      "/design-preview/product-10-1.webp": "/interiors/17.webp",
      "/design-preview/product-11-0.webp": "/interiors/18.webp",
      p84: "/interiors/19.webp",
      p90: "/interiors/20.webp",
      p92: "/interiors/21.webp",
      "/design-preview/product-6-0.webp": "/interiors/22.webp",
      "/design-preview/product-6-1.webp": "/interiors/23.webp",
      p109: "/interiors/24.webp",
      p131: "/interiors/25.webp",
      p132: "/interiors/26.webp",
      p140: "/interiors/27.webp",
      p202: "/interiors/28.webp",
      p253: "/interiors/29.webp",
      p359: "/interiors/30.webp",
      p559: "/interiors/31.webp",
      "/design-preview/product-3-0.webp": "/interiors/32.webp",
      "/design-preview/product-3-1.webp": "/interiors/33.webp",
      "/design-preview/product-1-0.webp": "/interiors/34.webp",
      "/design-preview/product-1-1.webp": "/interiors/35.webp",
      p1097: "/interiors/36.webp",
      "/design-preview/product-0-0.webp": "/interiors/37.webp",
      "/design-preview/product-0-1.webp": "/interiors/38.webp",
      p2092: "/interiors/39.webp",
    };
  for (const [sku, ref] of Object.entries(refs)) {
    let p = products.find((row) => row.sku === sku);
    if (!p) {
      p = {
        sku,
        slug: "",
        name: ref.name,
        c: ref.c,
        cat: ref.cat,
        g: [],
        stock: 0,
        price: 0,
        format: "",
        ok: false,
      };
      products.push(p);
    }
    if (ref.images.length) p.scene = ref.images;
  }
  products.forEach((p, id) => {
    p.id = id;
    p.galleryURLs = p.g.map((_, j) => j);
    if (p.scene) p.g = [...p.scene, ...p.g];
  });
  const cats = new Map(products.map((p) => [p.c, p.cat])),
    cart = {},
    key = "artisan-cart-v1";
  function readCart() {
    const items = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(items)) throw Error();
    return items;
  }
  function syncCart() {
    for (const k of Object.keys(cart)) delete cart[k];
    for (const row of readCart()) {
      const p = products.find((x) => x.slug === row.productSlug);
      if (p) cart[p.id] = row.quantity;
    }
  }
  function transfer() {
    try {
      const rows = readCart();
      for (const p of selected()) {
        if (
          !p.slug ||
          !p.ok ||
          rows.some((x) => x.productSlug === p.slug) ||
          p.stock < countLook(p)
        ) {
          notify("Проверьте состав корзины и наличие");
          return;
        }
        rows.push({ productSlug: p.slug, quantity: countLook(p) });
      }
      localStorage.setItem(key, JSON.stringify(rows));
      location.assign("/cart");
    } catch {
      notify("Корзина недоступна. Разрешите хранение данных сайта.");
    }
  }
  let path, timeout;
  const finishes = new Map();
  function finishFor(n) {
    if (!finishes.has(n))
      finishes.set(n, { rotate: false, scale: 100, sheen: 20 });
    return finishes.get(n);
  }
  function surfaceControls(n) {
    const v = finishFor(n);
    return `<details class="surface"><summary>Фактура и блеск</summary><label><input type="checkbox" data-look="rotate" ${v.rotate ? "checked" : ""}> Повернуть рисунок фасада на 90°</label><label>Масштаб фактуры <input type="range" min="100" max="240" step="10" data-look="scale" value="${v.scale}"></label><label>Блеск <input type="range" min="0" max="100" data-look="sheen" value="${v.sheen}"></label><small>Поворот и масштаб применяются к текстурам из галереи. Блеск имитирует отражённый свет.</small></details>`;
  }
  let frameJob;
  document.addEventListener("input", (e) => {
    const k = e.target.dataset.look;
    if (!k) return;
    const n = Number(path.split("/")[1]);
    finishFor(n)[k] =
      k === "rotate" ? e.target.checked : e.target.valueAsNumber;
    cancelAnimationFrame(frameJob);
    frameJob = requestAnimationFrame(() => {
      if (before) redraw(rooms[n]);
      else paint();
    });
  });
  function projectFinish(ctx, im, n, k, h, opt) {
    const draw = (x, y, width, height, skewX, skewY) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.transform(1, skewY, skewX, 1, 0, 0);
      const turn = k === "f" && opt.rotate;
      if (turn) ctx.rotate(Math.PI / 2);
      const ratio =
        (Math.max(
          (turn ? height : width) / im.width,
          (turn ? width : height) / im.height,
        ) *
          opt.scale) /
        100;
      const a = im.width * ratio,
        b = im.height * ratio;
      ctx.drawImage(im, -a / 2, -b / 2, a, b);
      ctx.restore();
    };
    if (n === 0 && k === "f") {
      draw(350, 160, 410, 510, 0, 0.365);
      ctx.save();
      ctx.beginPath();
      ctx.rect(522, 0, 278, h);
      ctx.clip();
      draw(665, 226, 320, 360, 0.025, -0.16);
      ctx.restore();
    } else if (n === 0) draw(505, 58, 900, 300, -0.85, 0.16);
    else draw(400, h / 2, 800, h, 0, 0);
  }

  // Dimensions in mm. Shelf packing with fixed grain along the long axis.
  function packPanels(panels, length, width) {
    const sheets = [];
    for (const [l, w] of panels
      .slice()
      .sort((a, b) => b[1] - a[1] || b[0] - a[0])) {
      if (l > length - 20 || w > width - 20 || l <= 0 || w <= 0)
        throw Error(
          "Деталь " +
            l +
            " × " +
            w +
            " мм не помещается на лист с учётом обрезки.",
        );
      let placed = false;
      for (const sheet of sheets) {
        const row = sheet.rows.find((row) => row.width >= w && row.free >= l);
        if (row) {
          row.free -= l + 4;
          placed = true;
          break;
        }
        if (sheet.free >= w) {
          sheet.free -= w + 4;
          sheet.rows.push({ width: w, free: length - 20 - l - 4 });
          placed = true;
          break;
        }
      }
      if (!placed)
        sheets.push({
          free: width - 20 - w - 4,
          rows: [{ width: w, free: length - 20 - l - 4 }],
        });
    }
    return sheets.length;
  }
  function formatSheet(p) {
    const m = p.format.match(/(\d{3,4})\s*[×хx*]\s*(\d{3,4})/i);
    if (!m) throw Error("Проверьте формат материала " + p.sku + " в каталоге.");
    return [+m[1], +m[2]];
  }
  function rowQuote(v, front, top, body) {
    const { length, height, depth, modules, shelves, gap } = v;
    const [tl, tw] = formatSheet(top),
      w = length / modules;
    if (!Number.isInteger(w) || w < 300 || w > 1000)
      throw Error(
        "Подберите число тумб. Ширина каждой должна быть целой, от 300 до 1 000 мм.",
      );
    if (depth + 40 > tw)
      throw Error("Столешница слишком узкая для корпуса со свесом 40 мм.");
    if (length > tl)
      throw Error(
        "Для этой длины нужен стык. Выберите более длинную столешницу или уменьшите ряд.",
      );
    const doors = w > 600 ? 2 : 1,
      fw = (w - (doors + 1) * gap) / doors,
      fh = height - 2 * gap,
      inner = w - 32;
    const parts = [
      ["Боковина", 2, height, depth],
      ["Дно", 1, inner, depth],
      ["Царга", 2, inner, 90],
      ["Полка", shelves, inner - 2, depth - 20],
      ["Фасад", doors, fh, fw],
    ].filter((a) => a[1]);
    const expand = (rows) =>
      rows.flatMap(([, q, l, b]) => Array(q * modules).fill([l, b]));
    const b = expand(parts.slice(0, -1)),
      f = expand(parts.slice(-1));
    const corpus = packPanels(b, ...formatSheet(body)),
      faces = packPanels(
        v.rotate ? f.map(([l, w]) => [w, l]) : f,
        ...formatSheet(front),
      );
    const edge =
      Math.ceil(
        (b.reduce((t, [l]) => t + l, 0) + 2 * (fh + fw) * f.length) / 100,
      ) / 10;
    const hinges = v.hinges * f.length;
    const topCut =
      ((length < tl ? tw : 0) + (depth + 40 < tw ? length : 0)) / 1000;
    const hdf = packPanels(
      Array(modules).fill([height - 4, w - 4]),
      2800,
      2070,
    );
    return {
      parts,
      corpus,
      faces,
      edge,
      hinges,
      doors: f.length,
      topCut,
      hdf,
      w,
    };
  }
  const quoteState = new Map();
  const fields = [
    ["length", "Длина ряда, мм", 2400, 300, 6000],
    ["modules", "Тумб", 4, 1, 16],
    ["height", "Высота корпуса, мм", 720, 400, 950],
    ["depth", "Глубина, мм", 560, 250, 800],
    ["shelves", "Полок на тумбу", 1, 0, 5],
    ["gap", "Зазор, мм", 2, 1, 6],
    ["hinges", "Петель на дверь", 2, 2, 5],
    ["sheet", "Распил, сом/лист", 300],
    ["edge", "Кромление, сом/м", 28],
    ["tape", "Кромка, сом/м", 30],
    ["cup", "Чашка 35 мм, сом", 32],
    ["hole", "Отверстие 5 мм, сом", 6],
    ["holes", "Отверстий 5 мм на тумбу", 12],
    ["cut", "Рез столешницы, сом/м", 100],
    ["back", "ХДФ, сом/лист", 0],
    ["backCut", "Распил ХДФ, сом/лист", 100],
    ["extra", "Ножки, крепёж и прочее, сом", 0],
    ["labor", "Сборка и монтаж, сом", 0],
  ];
  function showEstimate(r) {
    const set = selection(r),
      pick = (k) => set.find((s) => s.k === k)?.p;
    const front = pick("f"),
      top = pick("t"),
      handle = pick("h");
    const vals =
      quoteState.get(r) || Object.fromEntries(fields.map(([k, , v]) => [k, v]));
    quoteState.set(r, vals);
    if (!vals.initialized)
      Object.assign(vals, {
        initialized: true,
        sheet: rates.sheet,
        edge: rates.edge,
        cut: rates.countertopCut,
        backCut: rates.hdfSheet,
        cup: rates.drilling[35],
        hole: rates.drilling[5],
      });
    const controls = (list) =>
      list
        .map(
          ([key, name, , min = 0, max = 1000000]) =>
            `<label>${name}<input type="number" name="${key}" required min="${min}" max="${max}" step="${min || key === "holes" ? 1 : 0.01}" value="${vals[key]}"></label>`,
        )
        .join("");
    const selector = (key, title, items) =>
      "<label>" +
      title +
      '<select name="' +
      key +
      '">' +
      items
        .map(
          (p) =>
            '<option value="' +
            esc(p.sku) +
            '" ' +
            (p.sku === vals[key] ? "selected" : "") +
            ">" +
            esc(short(p) + " · " + money(p.price)) +
            "</option>",
        )
        .join("") +
      "</select></label>";
    const bodies = all
      .filter(
        (p) =>
          p.c === "ldsp" && /\b16 мм/.test(p.format) && p.price && p !== front,
      )
      .sort((a, b) => Number(b.sku === "171VL") - Number(a.sku === "171VL"));
    const hinges = all
      .filter((p) => /петля.*накладная навеска/i.test(p.name) && p.price)
      .sort(
        (a, b) => Number(b.sku === "9073662") - Number(a.sku === "9073662"),
      );
    modal(
      "Расчёт изготовления",
      `<div id="estimate"><p>Прямой ряд нижних тумб с распашными дверцами. Размеры задаются отдельно от фотографии.</p><div class="quoteFields">${controls(fields.slice(0, 7))}</div>${selector("body", "Корпус · ЛДСП 16 мм", bodies)}${selector("hinge", "Накладная петля", hinges)}
 <details><summary>Тарифы и дополнительные расходы</summary><p>Ставки работ из прайса Artisan. Кромка по 30 сом/м и количество отверстий заданы для примера. Уточните перед заказом.</p><div class="quoteFields">${controls(fields.slice(7))}</div></details>
 <div id="lines"></div><div id="subtotal" aria-live="polite"></div></div>`,
    );
    dlg.scrollTop = 0;
    const box = $("#estimate"),
      lines = $("#lines"),
      total = $("#subtotal");
    let rev = 0;
    function calc() {
      if (!box.isConnected) return;
      lines.innerHTML = "";
      total.textContent = "";
      try {
        for (const e of box.querySelectorAll("input,select")) {
          if (!e.validity.valid)
            throw Error(
              "Проверьте поле «" + e.parentNode.firstChild.textContent + "».",
            );
          vals[e.name] = e.tagName === "SELECT" ? e.value : e.valueAsNumber;
        }
        const body = sku(vals.body),
          hinge = sku(vals.hinge),
          v = vals;
        if (!body || !hinge) throw Error("Нужны ЛДСП 16 мм и накладные петли.");
        if (
          !["ldsp", "mdf", "tss-plita"].includes(front.c) ||
          top.c !== "stoleshnicy"
        )
          throw Error(
            "Для этой сметы выберите фасад МДФ, ЛДСП или TSS и обычную столешницу. Компакт-плиты требуют отдельной технологии.",
          );
        const q = rowQuote(
          { ...v, rotate: finishFor(rooms.indexOf(r)).rotate },
          front,
          top,
          body,
        );
        const rows = [],
          warnings = [];
        function add(title, qty, unit, price, p) {
          if (!qty || (!price && !p)) return;
          if (p && (!p.ok || p.stock < qty))
            warnings.push(
              p.sku +
                " · нужно " +
                qty +
                ", на складе " +
                (p.stock ?? "уточнить"),
            );
          if (p && !price) throw Error("Цена по запросу · " + p.sku);
          rows.push([
            title,
            qty.toLocaleString("ru-RU") + " " + unit + " × " + price,
            Math.round(qty * price * 100) / 100,
          ]);
        }
        add("Корпус · " + body.sku, q.corpus, "лист.", body.price, body);
        add("Фасады · " + short(front), q.faces, "лист.", front.price, front);
        add("Столешница · " + short(top), 1, "шт.", top.price, top);
        add("ХДФ 2800 × 2070", q.hdf, "лист.", v.back);
        add("Петли · " + hinge.sku, q.hinges, "шт.", hinge.price, hinge);
        if (handle)
          add("Ручки · " + handle.sku, q.doors, "шт.", handle.price, handle);
        add("Кромка", q.edge, "м", v.tape);
        add("Распил плит", q.faces + q.corpus, "лист.", v.sheet);
        add("Распил ХДФ", q.hdf, "лист.", v.backCut);
        add("Кромление", q.edge, "м", v.edge);
        add("Чашки Ø35", q.hinges, "шт.", v.cup);
        add("Присадка Ø5", v.holes * v.modules, "шт.", v.hole);
        add("Пропил столешницы", q.topCut, "м", v.cut);
        add("Прочие материалы", 1, "компл.", v.extra);
        add("Сборка и монтаж", 1, "заказ", v.labor);
        const missing = [
          !v.sheet && "распил плит",
          !v.edge && "кромление",
          !v.tape && "кромка",
          !v.cup && "чашки",
          !v.hole && "присадка",
          !v.backCut && "распил ХДФ",
          !v.cut && q.topCut && "пропил столешницы",
          !v.back && "стоимость ХДФ",
          !v.extra && "ножки, крепёж и прочее",
          !v.labor && "сборка и монтаж",
          "освещение, ящики, цоколь, вырезы и доставка",
        ].filter(Boolean);
        const checked = [body, hinge, front, top, handle]
          .filter(Boolean)
          .every((p) => p.stamp);
        lines.innerHTML = `<h3>Тумбы · ${v.modules} × ${q.w} мм · Двери · ${q.doors} шт.</h3><details><summary>Детали и допущения</summary>${q.parts.map(([name, num, l, w]) => "<p>" + name + " · " + l + " × " + w + " мм · " + num * v.modules + " шт.</p>").join("")}<p>Одна дверь до 600 мм, две при большей ширине. Корпус кромится по переднему торцу, фасад по периметру. Укладка рядами с учётом поворота рисунка фасадов, обрезка 10 мм по краям, пропил 4 мм. Свес столешницы 40 мм. Нулевые ставки исключены из суммы. Проверьте толщину фасада, петли и присадку перед производством.</p></details>
 ${rows.map(([title, qty, amount]) => '<div class="quoteLine"><span>' + esc(title) + "<small>" + esc(qty) + "</small></span><b>" + sum(amount) + "</b></div>").join("")}
 <p>Вне суммы · ${missing.join(", ")}.</p>`;
        total.innerHTML =
          '<div class="row"><span>Предварительно</span><b>' +
          sum(Math.round(rows.reduce((a, b) => a + b[2], 0) * 100) / 100) +
          "</b></div><small>" +
          (checked
            ? "Цены товаров проверены"
            : "Цены товаров по последним данным") +
          " · работы по введённым ставкам</small>" +
          (warnings.length
            ? '<small class="warn">Включено в смету, требуется уточнение · ' +
              esc(warnings.join(", ")) +
              "</small>"
            : "");
      } catch (e) {
        total.textContent = e.message;
      }
    }
    async function refresh() {
      const turn = ++rev;
      calc();
      await verify(
        [front, top, handle, sku(vals.body), sku(vals.hinge)].filter(Boolean),
      );
      if (turn === rev) calc();
    }
    box.oninput = (e) => (e.target.tagName === "SELECT" ? refresh() : calc());
    refresh();
  }

  const materials = [
    "ldsp",
    "mdf",
    "tss-plita",
    "hpl-compact-plita",
    "cdf-compact-plita",
  ];
  const surfaces = ["stoleshnicy", "hpl-compact-plita", "cdf-compact-plita"];
  const slotNames = {
    f: "Фасады",
    t: "Столешница",
    h: "Ручки",
    l: "Подсветка",
    d: "Наполнение ящика",
    extra: "Добавить из каталога",
  };
  const samples = new Map(),
    tones = new Map();
  function sample(p, j) {
    const url = p.g[(p.scene?.length || 0) + j];
    return url?.startsWith("/files/") ||
      url?.startsWith("https://artisan.shop.kg/")
      ? url
      : "/api/interiors/sample?slug=" +
          encodeURIComponent(p.slug) +
          "&index=" +
          j;
  }
  function stockText(p) {
    return (
      (p.stamp ? "Проверено " + p.stamp : "Снимок каталога") +
      " · " +
      (p.stock == null
        ? "Остаток уточняется"
        : "Остаток " + p.stock + " " + units(p))
    );
  }
  let stampSeq = 0;
  async function verify(list) {
    if (!list.length) return true;
    if (list.length > 100) {
      for (let i = 0; i < list.length; i += 100)
        if (!(await verify(list.slice(i, i + 100)))) return false;
      return true;
    }
    const seq = ++stampSeq;
    try {
      const res = await fetch("/api/cart/products", {
        method: "POST",
        body: JSON.stringify({ slugs: list.map((p) => p.slug) }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error();
      const data = (await res.json()).products.map((p) => ({
          slug: p.slug,
          stock: p.stockQuantity,
          price: p.price || 0,
          ok: !!(
            p.inStock &&
            p.price > 0 &&
            p.stockQuantity >= 1 &&
            p.purchaseMode === "cart"
          ),
        })),
        map = new Map(data.map((p) => [p.slug, p]));
      const stamp = new Date().toLocaleTimeString("ru-RU");
      for (const p of list)
        if (!(p.seq > seq)) {
          const fresh = map.get(p.slug);
          Object.assign(p, fresh || { ok: false, price: 0, stock: 0 }, {
            stamp,
            seq,
          });
        }
      return true;
    } catch {
      for (const p of list)
        if (!(p.seq > seq)) {
          p.stamp = "";
          p.seq = seq;
        }
      return false;
    }
  }
  function current(r) {
    return selection(r)
      .map((s) => s.p)
      .filter(Boolean);
  }
  async function checkRoom(r, transfer = false) {
    const list = current(r),
      prev = list.map((p) =>
        [p.price, p.ok, p.stock >= countLook(p)].join("/"),
      );
    const btn = $("[data-a=set]"),
      info = $("#sync");
    if (!info) return;
    btn.disabled = true;
    info.textContent = "Проверяем цены и остатки…";
    const ok = await verify(list);
    if (
      !info.isConnected ||
      current(r)
        .map((p) => p.id)
        .join() !== list.map((p) => p.id).join()
    )
      return;
    const changed = list.some(
      (p, i) => prev[i] !== [p.price, p.ok, p.stock >= countLook(p)].join("/"),
    );
    const temp = document.createElement("template");
    temp.innerHTML = room(r);
    const fresh = temp.content.querySelector(".choice");
    fresh.querySelector(".surface").replaceWith($(".surface"));
    $(".choice").replaceWith(fresh);
    update();
    info.textContent = !ok
      ? "Нет связи с магазином. Последние данные · повторить"
      : changed
        ? "Цена или наличие изменились. Проверьте подборку"
        : "Остатки и цены · " + (list[0]?.stamp || "обновить");
    if (transfer && ok && !changed && selected().length) {
      transfer();
    }
  }
  function openPicker(r, i) {
    const set = selection(r),
      slot = set[i],
      k = slot?.k || "extra";
    const groups = {
      f: materials,
      t:
        rooms.indexOf(r) === 3
          ? [...new Set([...materials, ...surfaces])]
          : surfaces,
      h: ["ruchki"],
      l: ["osveschenie"],
      d: ["organizaciya-kuhni", "nuomi", "furnitura"],
      other: [slot?.p?.c],
    }[k];
    const base = all.filter((p) => !groups || groups.includes(p.c));
    modal(
      slotNames[k] || slot.p.cat,
      `<div id="browse"><input id="query" type="search" aria-label="Поиск по каталогу" placeholder="Название, бренд или артикул"><div class="controls"><select aria-label="Категория" id="group"><option value="">Все категории</option>${[
        ...cats,
      ]
        .filter(([v]) => !groups || groups.includes(v))
        .map(
          ([v, t]) => '<option value="' + esc(v) + '">' + esc(t) + "</option>",
        )
        .join(
          "",
        )}</select><label><input type="checkbox" id="ready"> В наличии</label></div><small id="found"></small><div id="results"></div><div class="row"><button id="previous">← Назад</button><small id="page"></small><button id="next">Далее →</button></div></div>`,
    );
    let page = 0,
      token = 0,
      timer;
    const result = $("#results"),
      q = $("#query"),
      category = $("#group"),
      ready = $("#ready");
    async function draw() {
      const turn = ++token;
      const filtered = base.filter(
        (p) =>
          (!category.value || p.c === category.value) &&
          match(p, q.value) &&
          (!ready.checked || (p.ok && p.stock >= countLook(p))),
      );
      const list = filtered.slice(page * 18, page * 18 + 18);
      $("#found").textContent = filtered.length + " товаров · проверяем цены…";
      $("#page").textContent =
        page + 1 + " / " + Math.max(1, Math.ceil(filtered.length / 18));
      $("#previous").disabled = !page;
      $("#next").disabled = (page + 1) * 18 >= filtered.length;
      result.scrollTop = 0;
      function fill() {
        result.innerHTML =
          list
            .filter((p) => !ready.checked || (p.ok && p.stock >= countLook(p)))
            .map((p) => {
              const used = set.some((s, j) => j !== i && s.p === p);
              return `<button class="option" data-pid="${p.id}" ${used ? "disabled" : ""}>${cover(p.g[0])}<span>${esc(short(p))}<small>${esc([p.brand, p.sku, p.format].filter(Boolean).join(" · "))}</small><small>${used ? "Уже в подборке" : stockText(p)}${p.ok ? "" : " · Только просмотр"}</small></span><b>${money(p.price)}</b></button>`;
            })
            .join("") ||
          "<p>Нет подходящих товаров. Измените запрос или фильтр.</p>";
      }
      fill();
      const ok = await verify(list);
      if (turn !== token || !result.isConnected || !dlg.open) return;
      $("#found").textContent =
        filtered.length +
        " товаров · " +
        (ok ? "цены на странице проверены" : "нет связи, последние данные");
      fill();
    }
    result.onclick = (e) => {
      const b = e.target.closest("[data-pid]");
      if (!b) return;
      let p = products[b.dataset.pid];
      if (k === "extra" && p.c === "ruchki") {
        const h = set.findIndex((s) => s.k === "h");
        if (h >= 0) i = h;
      }
      const use = (j = -1) => {
        const target = set[i]?.k || "extra";
        if (target === "extra" && set.some((s) => s.p === p)) return;
        if (j >= 0) samples.set(p.id, j);
        set[i] = sub(p, target);
        dlg.close();
        redraw(r);
        checkRoom(r);
      };
      if (k === "f" || k === "t") {
        token++;
        modal(
          short(p),
          '<p class="note">Выберите фото фактуры без мебели и надписей. На поверхность переносится весь образец.</p><div id="textures">' +
            p.galleryURLs
              .map(
                (url, j) =>
                  '<button data-j="' +
                  j +
                  '">' +
                  cover(p.g[(p.scene?.length || 0) + j]) +
                  "Образец " +
                  (j + 1) +
                  "</button>",
              )
              .join("") +
            '</div><p id="sampleMsg"></p><button id="priceOnly">Только в расчёт</button><div class="tone"><label>Свой оттенок<input id="shade" type="color" value="#ac967c"></label><button id="manual">Примерить цвет</button></div>',
        );
        $("#manual").onclick = () => {
          tones.set(p.id, $("#shade").value);
          samples.set(p.id, -2);
          use();
        };
        $("#priceOnly").onclick = () => {
          samples.set(p.id, -1);
          use();
        };
        $("#textures").onclick = async (e) => {
          const b = e.target.closest("[data-j]");
          if (!b) return;
          const j = +b.dataset.j;
          $("#sampleMsg").textContent = "Загружаем фактуру…";
          try {
            await photo(sample(p, j));
            if (b.isConnected && dlg.open) use(j);
          } catch {
            if (b.isConnected)
              $("#sampleMsg").textContent =
                "Образец недоступен. Выберите другой или добавьте товар только в расчёт.";
          }
        };
      } else use();
    };
    q.oninput = () => {
      clearTimeout(timer);
      page = 0;
      token++;
      timer = setTimeout(() => {
        if (result.isConnected && dlg.open) draw();
      }, 260);
    };
    category.onchange = ready.onchange = () => {
      page = 0;
      draw();
    };
    $("#previous").onclick = () => {
      page--;
      draw();
    };
    $("#next").onclick = () => {
      page++;
      draw();
    };
    draw();
    q.focus();
  }
  function handleStyle(p) {
    const name = p.name.toLowerCase();
    const mm = Number(name.match(/aks\D*(\d+)/)?.[1]) || 160;
    const dark = /черн|графит|антрацит/.test(name),
      gold = /золот|латун|бронз|медн/.test(name);
    return {
      scale: Math.min(1.16, Math.max(0.12, mm / 200)),
      colors: dark
        ? ["#111", "#646464", "#222", "#111"]
        : gold
          ? ["#8f6731", "#ffecad", "#c38b39", "#745220"]
          : ["#656667", "#fff", "#a9adae", "#545554"],
    };
  }

  // Coordinates in the reference photo's 800 px frame. Layers are clipped before relighting.
  const layouts = [
    {
      f: [
        "179,13 521,139 521,320 299,320 179,216",
        "600,195 800,163 800,270 607,308 600,303",
        "517,259 558,254 600,276 600,304 607,309 800,271 800,320 517,320",
      ],
      t: [
        "178,0 723,0 723,7 713,13 706,22 667,29 670,47 684,64 707,75 742,77 773,73 788,58 795,38 795,29 765,22 763,16 757,12 757,3 749,3 748,11 741,10 736,13 730,7 730,0 800,0 800,103 537,128 178,3",
      ],
      handles: [
        [710, 204, 117, -0.17],
        [229, 69, 61, 0.39],
        [402, 131, 107, 0.38],
      ],
      led: [532, 144, 800, 115],
      level: 111,
    },
    {
      f: [
        "32,15 157,15 157,366 32,366",
        "167,38 425,38 425,174 167,174",
        "486,39 568,39 568,155 486,155",
        "158,257 490,257 490,366 158,366",
        "492,345 575,345 575,366 492,366",
        "577,257 637,257 637,366 577,366",
        "640,257 754,257 754,366 640,366",
      ],
      t: [
        "158,250 187,246 218,246 192,249 278,249 267,246 460,246 457,250 520,250 518,246 610,246 615,249 637,249 637,256 158,256",
      ],
      handles: [188, 251, 325, 398, 460, 606, 668, 723].map((x) => [
        x,
        265,
        25,
        0,
      ]),
      led: [177, 175, 485, 175],
      level: 154,
    },
    {
      f: [
        "116,46 230,64 230,141 116,138",
        "116,198 165,199 165,272 116,281",
        "230,66 250,68 255,93 282,97 282,195 230,195",
        "559,207 655,211 655,312 560,295",
        "532,209 557,208 557,298 532,296",
      ],
      t: [
        "191,202 242,199 286,199 310,204 349,204 413,207 417,216 442,219 445,215 502,209 535,211 535,217 450,232 191,207",
        "290,198 413,200 413,204 320,203",
        "450,193 655,193 655,203 451,199",
      ],
      handles: [218, 237, 256, 276].map((y) => [605, y, 48, 0.085]),
      level: 52,
    },
    {
      f: ["16,0 720,61 720,122 16,85", "24,399 529,376 529,461 24,503"],
      t: ["24,339 665,323 653,337 24,355"],
      handles: [
        [118, 409, 55, -0.05],
        [295, 399, 55, -0.05],
        [452, 391, 50, -0.05],
      ],
      led: [19, 87, 719, 124],
      level: 116,
    },
    {
      f: [
        "148,87 311,87 311,584 148,584",
        "149,590 311,590 311,799 224,799 224,640 149,640",
        "317,590 478,590 478,799 317,799",
        "481,590 639,590 639,618 534,615 508,621 519,669 552,723 592,742 548,799 481,799",
      ],
      t: [
        "317,570 348,570 348,573 400,573 400,569 475,569 475,574 592,574 592,569 800,569 800,584 317,584",
      ],
      handles: [
        [231, 563, 77, 0],
        [397, 608, 78, 0],
        [553, 606, 78, 0],
      ],
      led: [323, 423, 800, 423],
      level: 193,
    },
    {
      f: [
        "60,54 453,79 453,291 60,282",
        "0,468 347,463 347,620 0,640",
        "349,462 476,460 476,535 444,535 431,499 412,492 389,502 394,535 349,539",
        "478,459 597,458 597,486 487,496 509,534 478,534",
      ],
      t: ["0,451 595,443 595,453 0,462"],
      handles: [
        [135, 476, 47, -0.02],
        [278, 473, 47, -0.02],
        [411, 471, 45, -0.02],
      ],
      level: 191,
    },
  ];
  const palette = {
    "3027D": ["Зелёный лес", "#47564d"],
    3011: ["Лондон голубой", "#162a3e"],
    "3016D": ["Розовая ромашка", "#c39e95"],
    ALBEROMDFOREHOGAYO: ["Орех Огайо", "#6d4530", 1],
    ALBEROMDFBISKVIT: ["Бисквит", "#efe2cf"],
    ALBEROMDFPANNAKOTT: ["Панна-Котта", "#e9dfca"],
    "1086OW": ["Дуб Коми", "#855b37", 1],
    "4081OW": ["Дуб Делано", "#99877a", 1],
    "171VL": ["Тёмно-серый", "#595755"],
    "326S01": ["Кашемир", "#c9bfb1"],
    604: ["Еловый", "#435748"],
    430: ["Галечный", "#cec1ad"],
    "1860SE": ["Дуб Вотан", "#be8e5d", 1],
    60724: ["Фьорентино", "#e5ddd1", 1],
    1099: ["Тартуфо", "#403c3b", 1],
    4876: ["Светлый мрамор", "#dad9d5", 1],
    "8053C": ["Mystic Marble", "#524c48", 1],
    "8132H": ["Fornoli", "#ddd9d5", 1],
    "EKS.2300.192.B00104": ["Köprü · 192", "#242424"],
    "EKS.2075.064.B00138": ["Costa · 64", "#ba8e49"],
    "EKS.2090.200.T00601": ["Dolce · 200", "#d9b173"],
    "EKS.2170.016.080.B00138": ["Hawaii · 16", "#c39a58"],
    "3056002H": ["Ящик Nuomi", "#9a8066"],
    3186016: ["Корзина под лоток", "#b1b4b6"],
    12843003: ["Встроенный", "#f1dbac"],
    12823003: ["Наклонный", "#e8b566"],
  };
  const handles = Object.keys(palette).filter((k) => k.startsWith("EKS"));
  const wood = ["326S01", "171VL", "604", "430", "1860SE"];
  const sub = (p, k) => ({ p, k, active: p?.ok || false });
  function initial(r) {
    const n = rooms.indexOf(r);
    let a = r[3].map((code, i) =>
      sub(
        sku(code),
        i === 0
          ? "f"
          : (i === 1 && [0, 3, 4].includes(n)) ||
              (i === 2 && [2, 5].includes(n))
            ? "t"
            : sku(code).c === "ruchki"
              ? "h"
              : code === "3056002H"
                ? "d"
                : code === "12843003"
                  ? "l"
                  : "other",
      ),
    );
    if (n === 1) a.splice(1, 0, sub(sku("60724"), "t"));
    if (!a.some((s) => s.k === "h")) a.splice(2, 0, sub(null, "h"));
    return a;
  }
  const preset = (s, n) =>
    ({
      f: [3, 4].includes(n)
        ? wood
        : [
            "ALBEROMDFOREHOGAYO",
            "3027D",
            "3011",
            "3016D",
            "ALBEROMDFBISKVIT",
            "ALBEROMDFPANNAKOTT",
          ],
      t:
        n === 3
          ? wood
          : n === 2
            ? ["8053C", "8132H"]
            : ["60724", "1099", "4876"],
      h: handles,
      d: ["3056002H", "3186016"],
      l: ["12843003", "12823003"],
    })[s.k] || [];
  const cache = new Map();
  function photo(url) {
    if (!cache.has(url)) {
      let im = new Image();
      im.crossOrigin = "anonymous";
      im.src = assets[url] || url;
      cache.set(
        url,
        im
          .decode()
          .then(() => im)
          .catch((e) => {
            cache.delete(url);
            throw e;
          }),
      );
    }
    return cache.get(url);
  }
  function polygon(c, shape) {
    c.beginPath();
    shape.split(" ").forEach((xy, i) => {
      const [x, y] = xy.split(",").map(Number);
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    });
    c.closePath();
  }
  let version = 0;
  async function paint() {
    let canvas = $("#photo"),
      turn = ++version;
    if (!canvas) return;
    const n = Number(path.split("/")[1]),
      r = rooms[n],
      lay = layouts[n],
      set = selection(r),
      value = (k) => set.find((s) => s.k === k)?.p?.sku,
      orig = initial(r);
    const different = (k) => value(k) !== orig.find((s) => s.k === k)?.p?.sku;
    const opt = finishFor(n),
      base = await photo(r[2]),
      w = 1600,
      h = Math.round((w * base.height) / base.width);
    const layer = document.createElement("canvas");
    layer.width = w;
    layer.height = h;
    const c = layer.getContext("2d", { willReadFrequently: true });
    c.scale(2, 2);
    c.drawImage(base, 0, 0, 800, h / 2);
    if (!before) {
      for (const k of ["f", "t"]) {
        const code = value(k),
          p = sku(code),
          j = samples.get(p.id),
          m =
            j === -2
              ? ["", tones.get(p.id)]
              : j >= 0
                ? ["", "", 1]
                : palette[code];
        const original =
          j === -1 ||
          !m ||
          (j == null &&
            !different(k) &&
            !(k === "f" && n === 0 && (opt.rotate || opt.scale !== 100)));
        if (original && opt.sheen === 20) continue;
        const tex = document.createElement("canvas");
        tex.width = w;
        tex.height = h;
        const ctx = tex.getContext("2d", { willReadFrequently: true });
        ctx.scale(2, 2);
        let texture =
          j >= 0
            ? sample(p, j)
            : sku(code)
                .g.filter((g) => assets[g])
                .at(-1);
        if (original) ctx.drawImage(base, 0, 0, 800, h / 2);
        else if (m[2] && (texture || (n === 0 && k === "f"))) {
          let im = await photo(texture || sample(p, 0)).catch(() => null);
          if (im) projectFinish(ctx, im, n, k, h / 2, opt);
          else {
            ctx.fillStyle = m[1];
            ctx.fillRect(0, 0, 800, h / 2);
            notify("Фактура недоступна. Показан базовый оттенок.");
          }
        } else {
          ctx.fillStyle = m[1];
          ctx.fillRect(0, 0, 800, h / 2);
        }
        const raw = c.getImageData(0, 0, w, h).data,
          result = ctx.getImageData(0, 0, w, h),
          out = result.data;
        const shade = document.createElement("canvas");
        shade.width = w;
        shade.height = h;
        let sc = shade.getContext("2d");
        sc.filter = "blur(5px)";
        sc.drawImage(layer, 0, 0);
        const soft = sc.getImageData(0, 0, w, h).data;
        for (let i = 0; i < out.length; i += 4) {
          let l = raw[i] * 0.29 + raw[i + 1] * 0.6 + raw[i + 2] * 0.11,
            b = soft[i] * 0.29 + soft[i + 1] * 0.6 + soft[i + 2] * 0.11;
          let y = i / 4 / w / 2,
            x = ((i / 4) % w) / 2;
          let ref =
            k === "t" ? (n === 2 ? 218 : n === 0 ? 208 : 207) : lay.level;
          if (n === 1 && k === "f" && y < 175 && x > 165 && x < 635) ref = 96;
          if (n === 0 && k === "f" && x > 524) ref = 98;
          let a =
            (n === 0 || n === 3) && k === "f" ? 0.23 : k === "t" ? 0.25 : 0.9;
          let light = Math.min(
            1.42,
            Math.pow(Math.max(0, b + (l - b) * a) / ref, 0.79),
          );
          const gloss =
            (opt.sheen - (original ? 20 : 0)) *
            0.01 *
            Math.max(0, b - 65) *
            0.42;
          for (let j = 0; j < 3; j++) {
            const pigment = original
              ? raw[i + j]
              : out[i + j] * light +
                Math.max(0, light - 1) * 30 +
                (l - b) * 0.16;
            out[i + j] = pigment + gloss * (1 - pigment / 255);
          }
        }
        ctx.putImageData(result, 0, 0);
        for (const shape of lay[k]) {
          c.save();
          polygon(c, shape);
          c.clip();
          c.drawImage(tex, 0, 0, 800, h / 2);
          c.restore();
        }
      }
      if (n === 0 && value("d") === "3186016") {
        const metal = await photo("insert");
        c.save();
        polygon(c, "532,144 800,116 800,162 603,195 532,161");
        c.clip();
        c.drawImage(metal, 0, 0, 800, 320);
        c.restore();
      }
      if (value("l") && lay.led && different("l")) {
        let [x, y, u, v] = lay.led;
        c.save();
        c.shadowColor = "#ffb044";
        c.shadowBlur = 24;
        c.strokeStyle = "#ffe7b0";
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(u, v);
        c.stroke();
        c.stroke();
        c.restore();
      }
      let handle = value("h");
      if (handle) {
        let { scale, colors } = handleStyle(sku(handle));
        for (let [x, y, len, angle] of lay.handles) {
          let size = len * scale,
            thick = Math.max(2.6, len * 0.066);
          c.save();
          c.translate(x, y);
          c.rotate(angle);
          c.shadowColor = "#100a05c9";
          c.shadowBlur = 4;
          c.shadowOffsetY = 5;
          c.fillStyle = colors[0];
          for (let d of [-1, 1])
            c.fillRect(d * size * 0.38 - thick / 3, 0, thick * 0.7, thick);
          let g = c.createLinearGradient(0, -thick / 2, 0, thick / 2);
          colors.forEach((s, i) => g.addColorStop([0, 0.21, 0.58, 1][i], s));
          c.fillStyle = g;
          c.beginPath();
          c.roundRect(
            -size / 2,
            -thick / 2,
            size,
            thick,
            handle === handles[3] ? thick / 2 : 1,
          );
          c.fill();
          c.restore();
        }
      }
    }
    if (turn !== version || !canvas.isConnected) return;
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(layer, 0, 0);
  }
  let before = false;
  function room(r) {
    const n = rooms.indexOf(r),
      set = selection(r);
    return (
      crumbs(r[0], link("#rooms", "Интерьеры")) +
      `<div class="studioTitle row"><h1>${r[0]}</h1><button data-a="resetLook"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-rotate-ccw" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg> Сбросить</button></div>
<div class="work"><div class="stage"><div class="frame"><canvas id="photo" role="img" aria-label="Предпросмотр интерьера" style="aspect-ratio:800 / ${[320, 366, 366, 533, 1000, 800][n]}"></canvas><div id="detail"></div></div>
<div class="row compare"><button data-a="before" aria-pressed="${before}"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-images" aria-hidden="true"><path d="m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16"></path><path d="M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2"></path><circle cx="13" cy="7" r="1" fill="currentColor"></circle><rect x="8" y="2" width="14" height="14" rx="2"></rect></svg> ${before ? "К подборке" : "Исходное фото"}</button><button aria-label="Увеличить интерьер" data-a="full"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-maximize2 lucide-maximize-2" aria-hidden="true"><path d="M15 3h6v6"></path><path d="m21 3-7 7"></path><path d="m3 21 7-7"></path><path d="M9 21H3v-6"></path></svg></button></div>
<div class="row budget"><div><small>Добавить к заказу</small><strong id="cost" aria-live="polite"></strong></div><button class="btn" data-a="set">В корзину <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-shopping-bag" aria-hidden="true"><path d="M16 10a4 4 0 0 1-8 0"></path><path d="M3.103 6.034h17.794"></path><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"></path></svg></button></div><div id="omitted"></div><button data-a="refresh" id="sync">Обновить цены и остатки</button>
<p class="note fine">По 1 единице выбранных товаров, ручки по числу на фото. Без раскроя и сборки. </p></div>
<div class="choice">${r[1] === "Кухня" ? '<button class="estimateOpen" data-a="estimate">Рассчитать изготовление <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-calculator" aria-hidden="true"><rect width="16" height="20" x="4" y="2" rx="2"></rect><line x1="8" x2="16" y1="6" y2="6"></line><line x1="16" x2="16" y1="14" y2="18"></line><path d="M16 10h.01"></path><path d="M12 10h.01"></path><path d="M8 10h.01"></path><path d="M12 14h.01"></path><path d="M8 14h.01"></path><path d="M12 18h.01"></path><path d="M8 18h.01"></path></svg></button>' : ""}${surfaceControls(n)}<small class="fine">Примерка декоров. Оттенки и форма фурнитуры условные. Проверьте размеры и совместимость.</small>
${set
  .map(({ p, k, active }, i) => {
    const name =
      {
        f: "Фасады",
        t: n === 3 ? "Рабочая поверхность" : "Столешница",
        h: "Ручки",
        l: "Подсветка",
        d: "Наполнение ящика",
        extra: "Дополнительно",
      }[k] || p.cat;
    const options = preset({ k }, n).filter(
      (code) => !set.some((item, index) => index !== i && item.p?.sku === code),
    );
    return `<div class="pick"><div class="row"><h3>${name}</h3>${p ? '<label class="check"><input type="checkbox" aria-label="Выбрать ' + esc(p.sku) + '" value="' + p.id + '" ' + (p.ok && p.stock >= countLook(p) && !cart[p.id] ? (active ? "checked" : "") : "disabled") + ">" + (k === "h" ? countLook(p) + " × " : "") + money(p.price) + "</label>" : ""}</div>
<div class="swatches">${k === "h" ? '<button data-a="variant" data-slot="' + i + '" data-i="-1" aria-label="Без ручек" aria-pressed="' + !p + '"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ban" aria-hidden="true"><path d="M4.929 4.929 19.07 19.071"></path><circle cx="12" cy="12" r="10"></circle></svg></button>' : ""}${options
      .map((code) => {
        const v = sku(code),
          [label, col, tex] = palette[code];
        return `<button title="${esc(label)} · ${money(v.price)}" aria-label="${esc(label)}" aria-pressed="${v === p}" data-a="variant" data-i="${v.id}" data-slot="${i}"><span style="background:${col}">${tex || k === "d" || k === "l" ? cover(v.scene?.at(-1) || v.g[0]) : k === "h" ? '<b style="background:' + col + '"></b>' : ""}</span></button>`;
      })
      .join("")}</div>
${
  p
    ? `<a class="desc" href="#item/${p.id}">${esc(palette[p.sku]?.[0] || short(p))} <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up-right" aria-hidden="true"><path d="M7 7h10v10"></path><path d="M7 17 17 7"></path></svg></a>
<small>${esc([p.brand, p.sku, p.format].filter(Boolean).join(" · "))}${!p.ok || p.stock < countLook(p) ? (p.stock < countLook(p) ? " · Не хватает на складе" : " · Уточнить условия") : cart[p.id] ? " · В корзине" : ""}</small>`
    : "<small>Без накладных ручек</small>"
}
${p ? '<small class="inventory">' + stockText(p) + (samples.get(p.id) === -2 ? " · Цвет выбран вручную" : k === "other" || k === "extra" || samples.get(p.id) === -1 ? " · Без примерки" : (k === "d" && !["3056002H", "3186016"].includes(p.sku)) || (k === "l" && !layouts[n].led) ? " · Фото во вставке" : "") + "</small>" : ""}<button class="browseLink" data-a="catalogPick" data-i="${i}">${k === "extra" ? "Убрать из подборки" : "Выбрать из каталога"} <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg></button></div>`;
  })
  .join(
    "",
  )}<button class="browseLink" data-a="catalogPick" data-i="${set.length}"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-plus" aria-hidden="true"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg> Добавить из всего каталога · ${products.length}</button></div></div>` +
      group("Другие интерьеры", "#rooms") +
      scenes(rooms.filter((x) => x !== r).slice(0, 3))
    );
  }
  function countLook(p) {
    return p.c === "ruchki"
      ? layouts[Number(path.split("/")[1])].handles.length
      : 1;
  }
  function update() {
    const btn = $("[data-a=set]");
    if (!btn) return;
    const list = selected();
    $("#cost").textContent = sum(
      list.reduce((a, p) => a + p.price * countLook(p), 0),
    );
    btn.disabled = !list.length;
    const detail = $("#detail"),
      r = rooms[path.split("/")[1]];
    const missing = selection(r).filter(
      ({ p }) => p && (!p.ok || p.stock < countLook(p)) && !cart[p.id],
    );
    $("#omitted").textContent = missing.length
      ? "Не вошли в сумму · " +
        missing
          .map(
            ({ p }) =>
              p.sku +
              (p.stock < countLook(p)
                ? " (недостаточно на складе)"
                : " (уточнить условия)"),
          )
          .join(", ")
      : "";
    const items = selection(r).filter(
      (s) => s.p && ["h", "d", "l", "extra", "other"].includes(s.k),
    );
    detail.innerHTML = before
      ? ""
      : items
          .map(
            ({ p }) =>
              '<a href="#item/' +
              p.id +
              '" title="' +
              esc(p.name) +
              '">' +
              cover(p.g[0], p.name) +
              "</a>",
          )
          .join("");
  }
  function redraw(r) {
    before = false;
    const old = $(".stage"),
      y = scrollY,
      template = document.createElement("template");
    template.innerHTML = room(r);
    $(".choice").replaceWith(template.content.querySelector(".choice"));
    const bt = old.querySelector("[data-a=before]");
    bt.setAttribute("aria-pressed", "false");
    bt.lastChild.textContent = " Исходное фото";
    update();
    paint();
    scrollTo(0, y);
  }
  function visualClick(act, i, b, id) {
    if (act === "estimate") {
      showEstimate(rooms[id]);
      return true;
    }
    if (act === "catalogPick") {
      const r = rooms[id],
        set = selection(r);
      if (set[i]?.k === "extra") {
        set.splice(i, 1);
        redraw(r);
        checkRoom(r);
      } else openPicker(r, i);
      return true;
    }
    if (act === "refresh") {
      checkRoom(rooms[id]);
      return true;
    }
    if (act === "before") {
      before = !before;
      update();
      b.lastChild.textContent = before ? " К подборке" : " Исходное фото";
      b.setAttribute("aria-pressed", before);
      paint();
      return true;
    }
    if (act === "full") {
      modal(
        before ? "Исходное фото" : "Ваша подборка",
        '<img class="zoom" alt="Интерьер">',
      );
      $(".zoom").src = $("#photo").toDataURL("image/jpeg", 0.94);
      return true;
    }
    if (act === "resetLook") {
      finishes.delete(id);
      for (const p of current(rooms[id])) samples.delete(p.id);
      delete selections[rooms[id][0]];
      redraw(rooms[id]);
      checkRoom(rooms[id]);
      return true;
    }
    if (act === "variant") {
      let r = rooms[id],
        s = selection(r)[b.dataset.slot];
      if (products[i]) samples.delete(i);
      s.p = products[i] || null;
      s.active = !!s.p?.ok;
      redraw(r);
      checkRoom(r);
      return true;
    }
    return false;
  }

  const $ = (q) => document.querySelector(q),
    root = $("main"),
    dlg = $("dialog"),
    site = "https://artisan.shop.kg";
  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const money = (n) =>
      n ? Number(n.toFixed(2)).toLocaleString("ru-RU") + " сом" : "По запросу",
    sum = (n) => (n ? money(n) : "0 сом");
  const sku = (s) => products.find((p) => p.sku === s);
  const rooms = [
    [
      "Орех и светлый камень",
      "Кухня",
      "main",
      ["ALBEROMDFOREHOGAYO", "60724", "3056002H", "12843003"],
      [
        [63, 60],
        [75, 19],
        [86, 53],
      ],
    ],
    [
      "Зелёный лес",
      "Кухня",
      sku("3027D").g[0],
      ["3027D", "326S01", "EKS.2300.192.B00104", "9073663", "3017502"],
      [
        [57, 25],
        [25, 68],
      ],
    ],
    [
      "Глубокий синий",
      "Кухня",
      sku("3011").g[0],
      ["3011", "171VL", "8053C", "7036501"],
      [[81, 35]],
    ],
    [
      "Дуб и графит",
      "Гостиная",
      sku("1086OW").g[0],
      ["1086OW", "171VL", "12843003", "7036501"],
      [
        [22, 28],
        [65, 78],
      ],
    ],
    [
      "Мягкий кашемир",
      "Кухня",
      sku("326S01").g[0],
      ["326S01", "60724", "9073663", "12843003"],
      [[64, 45]],
    ],
    [
      "Пыльная роза",
      "Кухня",
      sku("3016D").g[0],
      ["3016D", "430", "1099", "9073663"],
      [[64, 28]],
    ],
  ];
  const ids = () => Object.keys(cart).map(Number),
    units = (p) =>
      p.c === "kromka"
        ? "м"
        : [
              "mdf",
              "ldsp",
              "hpl-compact-plita",
              "tss-plita",
              "cdf-compact-plita",
            ].includes(p.c)
          ? "лист"
          : "шт.";
  const cover = (url, alt = "", cls = "") =>
    !url
      ? '<span class="missing">Фото уточняется</span>'
      : `<img class="${cls}" src="${esc(assets[url] || url || "")}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'missing',textContent:'Фото уточняется'}))">`;
  const short = (p) =>
    ({
      "3027D": "Зелёный лес · Supra Mat",
      3011: "Лондон голубой · Supra Mat",
      "3016D": "Розовая ромашка · Supra Mat",
      30198: "Сахара крем · Supra Mat",
      "326S01": "Кашемировый бежевый",
      "171VL": "Тёмно-серый",
    })[p.sku] || p.name.replace(/2\.75\*1\.83/g, "").trim();
  const all = [...products].sort((a, b) => Number(b.ok) - Number(a.ok));
  const norm = (s) =>
    s
      .toLowerCase()
      .replaceAll("ё", "е")
      .replace(/[^a-zа-я0-9]/g, "");
  const match = (p, q) =>
    q
      .trim()
      .split(/\s+/)
      .every((t) =>
        norm(
          [p.name, p.sku, p.brand, p.cat, p.format, short(p)].join(" "),
        ).includes(norm(t)),
      );
  function notify(msg) {
    let n = $("#notice");
    n.textContent = msg;
    n.hidden = false;
    clearTimeout(timeout);
    timeout = setTimeout(() => (n.hidden = true), 2500);
  }
  const link = (u, t) => `<a href="${esc(u)}">${esc(t)}</a>`;
  const crumbs = (s, parent = "") =>
    `<div class="crumb"><a href="/">Главная</a> / ${parent ? parent + " / " : ""}${esc(s)}</div>`;
  const group = (name, url, label = "Смотреть все") =>
    `<div class="row section"><h2>${esc(name)}</h2><a href="${url}">${label} <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg></a></div>`;
  function modal(title, body) {
    dlg.innerHTML = `<div class="row"><h2>${esc(title)}</h2><button data-a="close" aria-label="Закрыть"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg></button></div>${body}`;
    dlg.showModal();
  }
  const scenes = (list) =>
    `<div class="scenes grid">${list.map((r) => `<a href="#room/${rooms.indexOf(r)}">${cover(r[2], r[0])}<small>${r[1]} · ${initial(r).filter((s) => s.p).length} поз.</small><div class="row">${r[0]} <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up-right" aria-hidden="true"><path d="M7 7h10v10"></path><path d="M7 17 17 7"></path></svg></div></a>`).join("")}</div>`;
  const selections = {};
  const selection = (r) => (selections[r[0]] ??= initial(r));
  function selected() {
    return [...document.querySelectorAll(".pick input:checked")].map(
      (x) => products[x.value],
    );
  }
  function render() {
    try {
      syncCart();
    } catch {
      notify("Не удалось прочитать корзину");
    }
    dlg.close();
    path = location.hash.slice(1);
    const r = /^room\/[0-5]$/.test(path) && rooms[+path.split("/")[1]];
    before = false;
    root.innerHTML = r
      ? room(r)
      : crumbs("Интерьеры") +
        "<h1>Примерка в интерьере</h1><p>Выберите интерьер, чтобы примерить декоры и фурнитуру.</p>" +
        scenes(rooms);
    if (r) {
      update();
      paint();
      checkRoom(r);
    }
    scrollTo(0, 0);
  }
  document.onchange = (e) => {
    const el = e.target;
    if (el.closest(".pick")) {
      selection(rooms[path.split("/")[1]]).find(
        (s) => s.p?.id === Number(el.value),
      ).active = el.checked;
      update();
    }
  };
  document.onclick = (e) => {
    const link = e.target.closest('a[href^="#item/"]');
    if (link) {
      e.preventDefault();
      const p = products[+link.hash.split("/")[1]];
      if (p?.slug) location.assign("/product/" + encodeURIComponent(p.slug));
      else notify("Карточка недоступна");
      return;
    }
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const act = b.dataset.a,
      id = Number(path.split("/")[1]);
    if (act === "close") return dlg.close();
    if (act === "set") return checkRoom(rooms[id], true);
    visualClick(act, Number(b.dataset.i), b, id);
  };
  window.onhashchange = render;
  window.onpageshow = (e) => {
    if (e.persisted) render();
  };
  render();
}
startStudio().catch(() => {
  document.querySelector("main").innerHTML =
    '<p>Не удалось загрузить каталог. <a href="/interiors">Попробовать снова</a></p>';
});
