import test from "node:test";
import assert from "node:assert/strict";
import {
  NONE,
  exportData,
  importData,
  normalizePattern,
  pick,
  resolve,
  settingsDefaults,
  suggestPattern,
  urlCandidates,
  urlMatches,
} from "../core/rules.js";
import flavor from "../flavor.js";

const MEET = "https://meet.google.com/abc-defg-hij";

test("urlMatches: 前方一致は区切りか末尾まで", () => {
  assert.ok(urlMatches(MEET, MEET));
  assert.ok(urlMatches(`${MEET}?authuser=1`, MEET));
  assert.ok(urlMatches(`${MEET}/`, MEET));
  assert.ok(urlMatches(`${MEET}#x`, MEET));
  assert.ok(!urlMatches(`${MEET}x`, MEET));
  assert.ok(!urlMatches("https://example.com/live", "https://example.com/li"));
});

test("urlMatches: 区切りで終わるパターンは続きを何でも許す", () => {
  assert.ok(urlMatches("https://example.com/docs/a", "https://example.com/docs/"));
  assert.ok(urlMatches("https://example.com/page?id=1&t=2", "https://example.com/page?id=1&"));
});

test("urlMatches: ワイルドカードとスキーム省略", () => {
  assert.ok(urlMatches("https://example.com/team/a/board", "https://example.com/team/*/board"));
  assert.ok(!urlMatches("https://example.com/team/a/list", "https://example.com/team/*/board"));
  assert.ok(urlMatches(MEET, "meet.google.com"));
  assert.ok(urlMatches("http://meet.google.com/x", "meet.google.com"));
  assert.ok(!urlMatches(MEET, "https://google.com"));
  assert.ok(!urlMatches("https://meetXgoogle.com/", "https://meet.google.com/"));
});

test("normalizePattern: 空・コメント・全一致は捨てる", () => {
  assert.equal(normalizePattern("  "), null);
  assert.equal(normalizePattern("# memo"), null);
  assert.equal(normalizePattern("*"), null);
  assert.equal(normalizePattern("**"), null);
  assert.equal(normalizePattern(` ${MEET} `), MEET);
});

const urlPick = (presets, url) => resolve(presets, url, null, flavor).preset;

test("resolve: 並び順が上の設定を使う、http(s) 以外は対象外", () => {
  const wide = { id: "a", urls: ["https://example.com/"] };
  const narrow = { id: "b", urls: ["https://example.com/live"] };
  assert.equal(urlPick([narrow, wide], "https://example.com/live/x").id, "b");
  assert.equal(urlPick([wide, narrow], "https://example.com/live/x").id, "a");
  assert.equal(urlPick([narrow, wide], "https://example.com/feed").id, "a");
  assert.equal(urlPick([narrow], "https://example.org/"), null);
  assert.equal(urlPick([{ id: "c", urls: ["chrome://*"] }], "chrome://newtab/"), null);
  assert.equal(urlPick([], undefined), null);
  assert.equal(resolve([wide], "https://example.com/", null, flavor).by, "url");
});

test("resolve: flavor の判定が結果を返せばそれを使い、返さなければ URL で決める", () => {
  const a = { id: "a", urls: ["https://example.com/"] };
  const b = { id: "b", urls: [] };
  const custom = {
    resolve: (presets, url, report) => (report?.special ? { ...NONE, preset: presets[1], by: "special" } : undefined),
  };
  assert.equal(resolve([a, b], "https://example.com/", { special: true }, custom).preset.id, "b");
  assert.equal(resolve([a, b], "https://example.com/", null, custom).preset.id, "a");
  assert.equal(resolve([a, b], "https://example.com/", null).preset.id, "a");
});

test("suggestPattern: 付け足しのクエリは落とし、本体のクエリは残す", () => {
  assert.equal(suggestPattern(`${MEET}?authuser=1#t`), MEET);
  assert.equal(suggestPattern("https://example.com/search?q=a"), "https://example.com/search?q=a");
  assert.equal(suggestPattern("chrome://extensions/"), "");
  assert.equal(suggestPattern("not a url"), "");
});

test("pick: 並び順が上の候補 → 同じ設定なら URL と表示", () => {
  assert.equal(pick([{ preset: { id: "a" }, by: "url", rank: 1 }, { preset: { id: "b" }, by: "x", rank: 0 }]).preset.id, "b");
  assert.equal(pick([{ preset: { id: "a" }, by: "x", rank: 0 }, { preset: { id: "a" }, by: "url", rank: 0 }]).by, "url");
  assert.equal(pick([]), null);
  assert.deepEqual(urlCandidates([{ id: "a", urls: ["example.com"] }], "https://example.com/").map((c) => c.rank), [0]);
});

test("settingsDefaults: flavor の既定値を足す", () => {
  assert.deepEqual(settingsDefaults(flavor), { enabled: true, presets: [] });
  assert.deepEqual(settingsDefaults({ defaults: { notify: true } }), { enabled: true, presets: [], notify: true });
});

test("exportData / importData: 書き出したものを読み込むと元に戻る", () => {
  const presets = [
    { id: "m", name: "会議", left: 0, top: 25, width: 1200, height: 800, urls: [MEET] },
    { id: "d", name: "資料", left: 1200, top: 25, width: 720, height: 1050, urls: [] },
  ];
  const data = JSON.parse(JSON.stringify(exportData({ enabled: false, presets }, flavor)));
  assert.equal(data.format, "window-presets");
  const back = importData(data, flavor);
  assert.equal(back.enabled, false);
  assert.deepEqual(back.presets, presets);
});

test("exportData / importData: flavor の項目を足せる", () => {
  const custom = {
    name: "Custom",
    format: "custom",
    exportSettings: (s) => ({ notify: s.notify !== false }),
    importSettings: (d) => ({ notify: d.notify !== false }),
    exportPreset: (p) => ({ tag: p.tag || "" }),
    importPreset: (p, state) => {
      const first = !state.seen;
      state.seen = true;
      return first ? { tag: String(p.tag) } : {};
    },
  };
  const data = exportData({ notify: false, presets: [{ id: "a", name: "a", left: 0, top: 0, width: 300, height: 300, urls: [], tag: "x" }] }, custom);
  assert.equal(data.notify, false);
  assert.equal(data.presets[0].tag, "x");
  const back = importData({ ...data, presets: [...data.presets, { ...data.presets[0], id: "b" }] }, custom);
  assert.equal(back.notify, false);
  assert.equal(back.presets[0].tag, "x");
  assert.ok(!("tag" in back.presets[1]));
  assert.throws(() => importData(data, flavor), /Window Presets で書き出したファイルではありません/);
});

test("importData: 形式が違う・数値でないものは読み込まない、値は整える", () => {
  assert.throws(() => importData({ sets: [] }, flavor), /Window Presets/);
  assert.throws(() => importData({ format: "window-presets", presets: [{ name: "x", left: "a", top: 0, width: 1, height: 1 }] }, flavor), /数値/);
  const r = importData(
    {
      format: "window-presets",
      presets: [
        { id: "a", name: " a ", left: 1.4, top: "2", width: 10, height: 10, urls: [" x.com/ ", "*", "x.com/"] },
        { id: "a", name: "", left: 0, top: 0, width: 800, height: 600 },
      ],
    },
    flavor,
  );
  assert.equal(r.enabled, true);
  const [a, b] = r.presets;
  assert.equal(a.name, "a");
  assert.deepEqual([a.left, a.top, a.width, a.height], [1, 2, 200, 150]);
  assert.deepEqual(a.urls, ["x.com/"]);
  assert.notEqual(b.id, "a");
  assert.equal(b.name, "設定");
  assert.deepEqual(b.urls, []);
});
