import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultMachineFolders,
  mergeNewDefaultFolders,
  upgradeFolderStages,
  buildWatcherScript,
  diffFolder,
  filterTopLevel,
  findRequestNumbers,
  matchRequestByName,
  nameSkeleton,
  normalizeMachineFolders,
  parseWatcherReport,
} from "../features/production/machine-folders";

test("finds site request numbers in GibLab file names, not sizes", () => {
  assert.deepEqual(findRequestNumbers("R-2045 Ivanov shkaf Raskroi.saw"), [
    "R-2045",
  ]);
  assert.deepEqual(findRequestNumbers("r2050_kuhnya"), ["R-2050"]);
  assert.deepEqual(findRequestNumbers("zayavka 2061 Petrov"), ["R-2061"]);
  assert.deepEqual(findRequestNumbers("№2077 тумба"), ["R-2077"]);
  assert.deepEqual(findRequestNumbers("Vitalii Garderob 2750x1830"), []);
  assert.deepEqual(findRequestNumbers("sub\\R-2045 a.mpr"), ["R-2045"]);
});

test("matches a client by transliterated name only when unique", () => {
  assert.equal(nameSkeleton("Виталий"), nameSkeleton("Vitalij"));
  assert.equal(nameSkeleton("Виталий"), nameSkeleton("Vitalii"));
  const requests = [
    { id: "a", contactName: "Виталий" },
    { id: "b", contactName: "Асель Мамбетова" },
  ];
  assert.equal(
    matchRequestByName("Vitaliy Garderob (sait)", requests)?.id,
    "a",
  );
  assert.equal(matchRequestByName("Mambetova kuhnya.saw", requests)?.id, "b");
  assert.equal(matchRequestByName("Shkaf 1", requests), null);
  assert.equal(
    matchRequestByName("Vitalii", [
      ...requests,
      { id: "c", contactName: "Виталий К." },
    ]),
    null,
  );
});

test("diff adds new files, keeps known ones and removes missing", () => {
  const active = [
    { id: "1", folderId: "holzma", fileName: "A.saw" },
    { id: "2", folderId: "holzma", fileName: "B.saw" },
    { id: "3", folderId: "excitech", fileName: "C" },
  ];
  const diff = diffFolder(active, {
    id: "holzma",
    ok: true,
    files: [
      { name: "a.saw", size: 1, modifiedAt: null },
      { name: "D.saw", size: 1, modifiedAt: null },
    ],
  });
  assert.deepEqual(
    diff.added.map((f) => f.name),
    ["D.saw"],
  );
  assert.deepEqual(
    diff.kept.map((k) => k.id),
    ["1"],
  );
  assert.deepEqual(diff.removedIds, ["2"]);
  const offline = diffFolder(active, { id: "holzma", ok: false, files: [] });
  assert.deepEqual(offline.removedIds, []);
  assert.deepEqual(offline.added, []);
});

test("parses PowerShell reports with single objects and nulls", () => {
  const report = parseWatcherReport({
    computer: "GIBLAB-PC",
    folders: {
      id: "excitech",
      ok: true,
      files: { name: "R-2045", size: 10, modified: "2026-11-21T07:00:00Z" },
    },
  });
  assert.equal(report?.folders.length, 1);
  assert.equal(report?.folders[0].files[0].name, "R-2045");
  assert.equal(
    report?.folders[0].files[0].modifiedAt?.toISOString(),
    "2026-11-21T07:00:00.000Z",
  );
  const empty = parseWatcherReport({
    folders: [{ id: "holzma", ok: true, files: null }],
  });
  assert.deepEqual(empty?.folders[0].files, []);
});

test("normalizes folder settings and the watcher script embeds key once", () => {
  const folders = normalizeMachineFolders([
    { id: "holzma", name: "HOLZMA", path: "\\\\M03\\HolzmaKroy" },
    { id: "holzma", name: "Dup", path: "x" },
    { name: "", path: "" },
  ]);
  assert.equal(folders.length, 2);
  assert.notEqual(folders[1].id, "holzma");
  const script = buildWatcherScript({
    siteUrl: "https://artisan.shop.kg/",
    key: "k'1",
  });
  assert.match(script, /\$Key = 'k''1'/);
  assert.match(script, /\$Site = 'https:\/\/artisan\.shop\.kg'/);
  assert.equal(script.split("#PSSTART").length, 2);
  assert.match(script, /^@echo off\r\n/);
  // После переезда сайта на другой сервер окно не должно держать старое
  // соединение: каждый запрос открывает новое и заново узнаёт адрес.
  const calls = script.match(/Invoke-RestMethod [^\r\n]*/g) ?? [];
  assert.ok(calls.length >= 5);
  for (const call of calls) assert.match(call, /-DisableKeepAlive/);
});

test("a truncated snapshot never marks files as removed", () => {
  const many = Array.from({ length: 1001 }, (_, i) => ({
    name: `f${i}`,
    size: 1,
  }));
  const report = parseWatcherReport({
    folders: [{ id: "holzma", ok: true, files: many }],
  });
  assert.equal(report?.folders[0].truncated, true);
  assert.equal(report?.folders[0].files.length, 1000);
  const diff = diffFolder(
    [{ id: "x", folderId: "holzma", fileName: "old" }],
    report!.folders[0],
  );
  assert.deepEqual(diff.removedIds, []);
  const flagged = parseWatcherReport({
    folders: [{ id: "holzma", truncated: true, files: [] }],
  });
  assert.deepEqual(
    diffFolder(
      [{ id: "x", folderId: "holzma", fileName: "old" }],
      flagged!.folders[0],
    ).removedIds,
    [],
  );
});

test("subfolder files are dropped unless the folder watches subfolders", () => {
  const top = filterTopLevel({
    id: "excitech",
    ok: true,
    files: [
      { name: "R-2045", size: 1, modifiedAt: null },
      { name: "arhiv\\old1", size: 1, modifiedAt: null },
    ],
  });
  assert.deepEqual(
    top.files.map((f) => f.name),
    ["R-2045"],
  );
  const [folder] = normalizeMachineFolders([
    { id: "a", name: "A", path: "x", recurse: true },
  ]);
  assert.equal(folder.recurse, true);
  assert.match(
    buildWatcherScript({ siteUrl: "https://x", key: "k" }),
    /if \(\$f\.recurse\)/,
  );
});

test("a new default machine is added once to saved folders", () => {
  const saved = defaultMachineFolders.slice(0, 3);
  const first = mergeNewDefaultFolders(saved, null);
  assert.deepEqual(
    first.folders.map((folder) => folder.id),
    ["holzma", "altendorf", "excitech", "nesting"],
  );
  assert.equal(first.folders[3].path, "\\\\DESKTOP-1866\\NESTING_WORK");
  assert.equal(first.changed, true);
  // Удалили Nesting руками — назад не возвращается.
  const again = mergeNewDefaultFolders(saved, first.offered);
  assert.equal(again.folders.length, 3);
  assert.equal(again.changed, false);
  // Уже вписан вручную под другим id — не дублируем.
  const manual = mergeNewDefaultFolders(
    [
      ...saved,
      {
        id: "x1",
        name: "Nesting",
        path: "\\\\desktop-1866\\nesting_work",
        stage: "",
        recurse: false,
      },
    ],
    null,
  );
  assert.equal(manual.folders.length, 4);
});

test("Nesting moves like a saw and Excitech closes the order, once", () => {
  const saved = [
    {
      id: "holzma",
      name: "H",
      path: "\\\\a\\b",
      stage: "cutting" as const,
      recurse: false,
    },
    {
      id: "excitech",
      name: "E",
      path: "\\\\c\\d",
      stage: "" as const,
      recurse: true,
    },
    {
      id: "nesting",
      name: "N",
      path: "\\\\e\\f",
      stage: "" as const,
      recurse: false,
    },
    {
      id: "x1",
      name: "X",
      path: "\\\\g\\h",
      stage: "" as const,
      recurse: false,
    },
  ];
  const { folders, changed } = upgradeFolderStages(saved);
  assert.equal(changed, true);
  assert.deepEqual(
    folders.map((folder) => folder.stage),
    ["cutting", "drilling", "cutting", ""],
  );
  assert.equal(folders[1].recurse, true);
  assert.equal(upgradeFolderStages(folders).changed, false);
  assert.equal(
    normalizeMachineFolders([{ name: "E", path: "x", stage: "drilling" }])[0]
      .stage,
    "drilling",
  );
});
