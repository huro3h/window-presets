import flavor from "/flavor.js";
import {
  boundsOf,
  formatBounds,
  newId,
  normalizePattern,
  resolve,
  settingsDefaults,
  suggestPattern,
} from "./rules.js";

const $ = (id) => document.getElementById(id);
const DEFAULTS = settingsDefaults(flavor);
const LABELS = { url: "URL", ...(flavor.labels || {}) };

let settings = { ...DEFAULTS };
let win;
let tab;
let report;
let renderExtra = () => {};

async function save(patch) {
  settings = { ...settings, ...patch };
  await chrome.storage.sync.set(patch);
  render();
}

let toastTimer = null;
let undoAction = null;

function hideToast() {
  clearTimeout(toastTimer);
  undoAction = null;
  $("toast").hidden = true;
}

function showUndo(text, action) {
  clearTimeout(toastTimer);
  undoAction = action;
  $("toastText").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(hideToast, 8000);
}

function statusText(r) {
  if (r.preset) return `${LABELS[r.by] ?? r.by}「${r.preset.name}」にマッチ`;
  return flavor.statusText?.(r) ?? "どの設定にも当たっていません";
}

function render() {
  $("enabled").checked = settings.enabled;

  const r = tab ? resolve(settings.presets, tab.url, report, flavor) : { preset: null };
  $("match").textContent = statusText(r);

  const select = $("target");
  const prev = select.value;
  select.replaceChildren(...settings.presets.map((p) => new Option(p.name, p.id)));
  if (settings.presets.some((p) => p.id === prev)) select.value = prev;
  select.disabled = $("link").disabled = settings.presets.length === 0;

  const list = $("presets");
  list.replaceChildren(
    ...settings.presets.map((p) => {
      const li = document.createElement("li");
      const info = document.createElement("div");
      info.className = "info";
      const name = document.createElement("div");
      name.className = "name";
      name.textContent = p.name;
      for (const text of flavor.badges?.(p) || []) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = text;
        name.append(badge);
      }
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = formatBounds(p);
      const count = document.createElement("div");
      count.className = "meta";
      count.textContent = flavor.countText?.(p) ?? `URL ${p.urls.length}件`;
      info.append(name, meta, count);

      const apply = document.createElement("button");
      apply.textContent = "適用";
      apply.title = "今のウィンドウにこの位置とサイズを当てる";
      apply.addEventListener("click", async () => {
        await chrome.runtime.sendMessage({ type: "apply", windowId: win.id, presetId: p.id });
        window.close();
      });

      const overwrite = document.createElement("button");
      overwrite.textContent = "上書き";
      overwrite.title = "今のウィンドウの位置とサイズで上書きする";
      overwrite.addEventListener("click", async () => {
        const before = boundsOf(p);
        await save({
          presets: settings.presets.map((x) => (x.id === p.id ? { ...x, ...boundsOf(win) } : x)),
        });
        showUndo(`「${p.name}」を上書きしました`, () =>
          save({
            presets: settings.presets.map((x) => (x.id === p.id ? { ...x, ...before } : x)),
          }),
        );
      });

      li.append(info, apply, overwrite);
      return li;
    }),
  );
  $("empty").hidden = settings.presets.length > 0;
  $("current").textContent = formatBounds(boundsOf(win));
  renderExtra(settings);
}

async function init() {
  settings = await chrome.storage.sync.get(DEFAULTS);
  win = await chrome.windows.getCurrent();
  [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (tab) ({ reports: { [tab.id]: report } = {} } = await chrome.storage.session.get("reports"));
  $("pattern").value = tab ? suggestPattern(tab.url) : "";
  $("name").placeholder = flavor.namePlaceholder ?? "名前(例: 会議)";

  $("enabled").addEventListener("change", (e) => save({ enabled: e.target.checked }));
  $("undo").addEventListener("click", async () => {
    const action = undoAction;
    hideToast();
    await action?.();
  });

  $("add").addEventListener("click", async () => {
    win = await chrome.windows.getCurrent();
    const name = $("name").value.trim() || `設定 ${settings.presets.length + 1}`;
    const preset = { id: newId(), name, ...boundsOf(win), urls: [], ...(flavor.newPreset?.() || {}) };
    $("name").value = "";
    await save({ presets: [...settings.presets, preset] });
    $("target").value = preset.id;
  });

  $("link").addEventListener("click", () => {
    const pattern = normalizePattern($("pattern").value);
    const id = $("target").value;
    if (!pattern || !id) return;
    save({
      presets: settings.presets.map((p) =>
        p.id === id && !p.urls.includes(pattern) ? { ...p, urls: [...p.urls, pattern] } : p,
      ),
    });
  });

  const manifest = chrome.runtime.getManifest();
  $("appName").textContent = manifest.name;
  $("version").textContent = `v${manifest.version}`;
  $("options").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });

  if (flavor.popup) renderExtra = flavor.popup($("extra"), { save }) || renderExtra;

  render();
}

init();
