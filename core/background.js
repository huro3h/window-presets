import flavor from "/flavor.js";
import { resolve, settingsDefaults } from "./rules.js";

const DEFAULTS = settingsDefaults(flavor);
const APPLIED_KEY = "applied";
const REPORTS_KEY = "reports";

async function getMap(key) {
  const { [key]: map = {} } = await chrome.storage.session.get(key);
  return map;
}

async function setEntry(key, id, value) {
  const map = await getMap(key);
  if (value) map[id] = value;
  else delete map[id];
  await chrome.storage.session.set({ [key]: map });
}

const setApplied = (windowId, presetId) => setEntry(APPLIED_KEY, windowId, presetId);
const setReport = (tabId, report) => setEntry(REPORTS_KEY, tabId, report);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function applyBounds(windowId, preset) {
  let win = await chrome.windows.get(windowId);
  if (win.state !== "normal") {
    const wasFullscreen = win.state === "fullscreen";
    await chrome.windows.update(windowId, { state: "normal" });
    for (let i = 0; i < 20; i++) {
      win = await chrome.windows.get(windowId);
      if (win.state === "normal") break;
      await sleep(100);
    }
    if (wasFullscreen) await sleep(400);
  }
  await chrome.windows.update(windowId, {
    left: preset.left,
    top: preset.top,
    width: preset.width,
    height: preset.height,
  });
}

async function afterApply(tabId, preset) {
  if (!flavor.onApplied) return;
  const settings = await chrome.storage.sync.get(DEFAULTS);
  await flavor.onApplied({ tabId, preset, settings });
}

let queue = Promise.resolve();
function enqueue(fn) {
  queue = queue.then(fn).catch((e) => console.warn(`[${flavor.format}]`, e));
  return queue;
}

async function evaluate(tab) {
  if (!tab || !tab.active || tab.windowId === chrome.windows.WINDOW_ID_NONE) return;
  const { enabled, presets } = await chrome.storage.sync.get(DEFAULTS);
  if (!enabled) return void (await setApplied(tab.windowId, null));
  const reports = await getMap(REPORTS_KEY);
  const { preset, pending } = resolve(presets, tab.url, reports[tab.id], flavor);
  if (pending) return;
  const applied = await getMap(APPLIED_KEY);

  if (!preset) {
    if (applied[tab.windowId]) await setApplied(tab.windowId, null);
    return;
  }
  if (applied[tab.windowId] === preset.id) return;

  const win = await chrome.windows.get(tab.windowId);
  if (win.type !== "normal" && win.type !== "popup") return;
  await setApplied(tab.windowId, preset.id);
  try {
    await applyBounds(tab.windowId, preset);
    afterApply(tab.id, preset).catch(() => {});
  } catch (e) {
    console.warn(`[${flavor.format}] apply failed`, e);
    await setApplied(tab.windowId, null);
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) enqueue(() => evaluate(tab));
});

chrome.tabs.onRemoved.addListener((tabId) => enqueue(() => setReport(tabId, null)));

chrome.tabs.onActivated.addListener(({ tabId }) => {
  enqueue(async () => evaluate(await chrome.tabs.get(tabId)));
});

chrome.windows.onRemoved.addListener((windowId) => enqueue(() => setApplied(windowId, null)));

async function migrate() {
  if (!flavor.migrate) return;
  const { presets } = await chrome.storage.sync.get(DEFAULTS);
  const next = flavor.migrate(presets);
  if (next) await chrome.storage.sync.set({ presets: next });
}
chrome.runtime.onInstalled.addListener(() => enqueue(migrate));
chrome.runtime.onStartup.addListener(() => enqueue(migrate));

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "page-report" && sender.tab?.id != null) {
    const tabId = sender.tab.id;
    enqueue(async () => {
      await setReport(tabId, msg.report);
      await evaluate(await chrome.tabs.get(tabId));
    });
    return;
  }
  if (msg?.type !== "apply") return;
  enqueue(async () => {
    const { presets } = await chrome.storage.sync.get(DEFAULTS);
    const preset = presets.find((p) => p.id === msg.presetId);
    if (!preset) return sendResponse({ ok: false });
    try {
      await setApplied(msg.windowId, preset.id);
      await applyBounds(msg.windowId, preset);
      const [tab] = await chrome.tabs.query({ active: true, windowId: msg.windowId });
      afterApply(tab?.id, preset).catch(() => {});
      sendResponse({ ok: true });
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    }
  });
  return true;
});
