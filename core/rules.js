export const DEFAULTS = {
  enabled: true,
  presets: [],
};

export const MIN_WIDTH = 200;
export const MIN_HEIGHT = 150;

export function settingsDefaults(flavor = {}) {
  return { ...DEFAULTS, ...(flavor.defaults || {}) };
}

export function newId() {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function boundsOf(win) {
  return {
    left: Math.round(win.left),
    top: Math.round(win.top),
    width: Math.round(win.width),
    height: Math.round(win.height),
  };
}

export function formatBounds(p) {
  return `${p.width}×${p.height}・位置 ${p.left}, ${p.top}`;
}

export function normalizePattern(input) {
  if (typeof input !== "string") return null;
  let s = input.trim();
  if (!s || s.startsWith("#")) return null;
  s = s.replace(/\*{2,}/g, "*");
  if (s === "*") return null;
  return s;
}

export function suggestPattern(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return "";
  }
  if (!/^https?:$/.test(u.protocol)) return "";
  const base = `${u.origin}${u.pathname}`;
  if (!u.search) return base;
  const queryIsBody = u.pathname === "/" || /\/(watch|search|results)$/.test(u.pathname);
  return queryIsBody ? `${base}${u.search}` : base;
}

const escapeRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

export function patternToRegExp(pattern) {
  const p = normalizePattern(pattern);
  if (!p) return null;
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(p) ? "" : "https?://";
  const re = p.split("*").map(escapeRe).join(".*");
  const tail = /[/?#&=*]$/.test(p) ? ".*" : "(?:[/?#].*)?";
  return new RegExp(`^${scheme}${re}${tail}$`, "i");
}

export function urlMatches(url, pattern) {
  const re = patternToRegExp(pattern);
  return !!re && typeof url === "string" && re.test(url);
}

export function urlCandidates(presets, url) {
  if (typeof url !== "string" || !/^https?:/i.test(url)) return [];
  const out = [];
  (presets || []).forEach((preset, rank) => {
    if ((preset.urls || []).some((pattern) => urlMatches(url, pattern))) {
      out.push({ preset, by: "url", rank });
    }
  });
  return out;
}

export function pick(candidates) {
  let best = null;
  for (const c of candidates) {
    if (!best || c.rank < best.rank || (c.rank === best.rank && c.by === "url")) best = c;
  }
  return best;
}

export const NONE = Object.freeze({ preset: null, by: null, pending: false, notLive: false });

export function pickResult(candidates) {
  const c = pick(candidates);
  return c ? { ...NONE, preset: c.preset, by: c.by } : NONE;
}

export function resolve(presets, url, report, flavor = {}) {
  return flavor.resolve?.(presets, url, report) ?? pickResult(urlCandidates(presets, url));
}

export function exportData(settings, flavor = {}) {
  return {
    format: flavor.format,
    version: 1,
    enabled: settings.enabled !== false,
    ...(flavor.exportSettings?.(settings) || {}),
    presets: (settings.presets || []).map((p) => ({
      id: p.id,
      name: p.name,
      left: p.left,
      top: p.top,
      width: p.width,
      height: p.height,
      urls: p.urls || [],
      ...(flavor.exportPreset?.(p) || {}),
    })),
  };
}

export function importData(data, flavor = {}) {
  if (!flavor.format || data?.format !== flavor.format || !Array.isArray(data.presets)) {
    throw new Error(`${flavor.name} で書き出したファイルではありません`);
  }
  const int = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
  const ids = new Set();
  const state = {};
  const presets = [];
  for (const p of data.presets) {
    const b = { left: int(p?.left), top: int(p?.top), width: int(p?.width), height: int(p?.height) };
    if (typeof p?.name !== "string" || Object.values(b).some((v) => v === null)) {
      throw new Error("位置とサイズが数値でない設定があります");
    }
    let id = typeof p.id === "string" && p.id ? p.id : newId();
    if (ids.has(id)) id = newId();
    ids.add(id);
    presets.push({
      id,
      name: p.name.trim() || "設定",
      left: b.left,
      top: b.top,
      width: Math.max(MIN_WIDTH, b.width),
      height: Math.max(MIN_HEIGHT, b.height),
      urls: [...new Set((Array.isArray(p.urls) ? p.urls : []).map(normalizePattern).filter(Boolean))],
      ...(flavor.importPreset?.(p, state) || {}),
    });
  }
  return { enabled: data.enabled !== false, ...(flavor.importSettings?.(data) || {}), presets };
}
