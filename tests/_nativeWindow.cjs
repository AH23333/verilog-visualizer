'use strict';

const SURFACE_EXPR = `(async () => {
  const tauri = window.__TAURI__;
  const win = tauri && tauri.window && tauri.window.getCurrentWindow ? tauri.window.getCurrentWindow() : null;
  if (!win) return { error: 'Tauri current window unavailable' };
  const plain = async (name) => {
    const value = await win[name]();
    if (value == null || typeof value !== 'object') return value;
    if (typeof value.toJSON === 'function') return value.toJSON();
    return { x: value.x, y: value.y, width: value.width, height: value.height, type: value.type };
  };
  const rect = (selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  return {
    viewport: { innerWidth, innerHeight, outerWidth, outerHeight, dpr: devicePixelRatio },
    native: {
      innerSize: await plain('innerSize'),
      outerSize: await plain('outerSize'),
      scaleFactor: await plain('scaleFactor'),
      isMaximized: await plain('isMaximized'),
      isFullscreen: await plain('isFullscreen'),
    },
    dom: { html: rect('html'), root: rect('#root'), shell: rect('.ide-shell') },
  };
})()`;

function geometryDelta(surface, tolerance = 2) {
  const native = surface && surface.native;
  const viewport = surface && surface.viewport;
  if (!native || !viewport || !native.innerSize || !(native.scaleFactor > 0)) {
    return { ok: false, reason: 'native/viewport 读数缺席', surface };
  }
  const expectedWidth = native.innerSize.width / native.scaleFactor;
  const expectedHeight = native.innerSize.height / native.scaleFactor;
  const deltaWidth = Math.abs(expectedWidth - viewport.innerWidth);
  const deltaHeight = Math.abs(expectedHeight - viewport.innerHeight);
  return {
    ok: deltaWidth <= tolerance && deltaHeight <= tolerance,
    reason: 'native innerSize/scaleFactor 与 WebView 视口不一致',
    expected: { width: expectedWidth, height: expectedHeight },
    actual: { width: viewport.innerWidth, height: viewport.innerHeight },
    delta: { width: deltaWidth, height: deltaHeight },
    surface,
  };
}

async function readSurface(client) {
  return client.evalExpr(SURFACE_EXPR);
}

async function waitForNativeWebViewGeometry(client, label, { normal = false, timeout = 15000 } = {}) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    try {
      const surface = await readSurface(client);
      const delta = geometryDelta(surface);
      last = delta;
      if (delta.ok && (!normal || (!surface.native.isMaximized && !surface.native.isFullscreen))) {
        return { surface, delta };
      }
      if (delta.ok && normal) last = { ...delta, reason: '窗口仍处于最大化或全屏' };
    } catch (error) {
      last = { ok: false, reason: String(error && error.message || error) };
    }
    await client.sleep(150);
  }
  throw new Error(`${label} 超时：${JSON.stringify(last)}`);
}

async function restoreNormalWindow(client, label = '恢复普通窗') {
  await client.waitFor('真实 Tauri 桥', () => client.evalExpr('!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)'), 30000, 200);
  let surface = await readSurface(client);
  if (surface.native.isFullscreen) {
    await client.evalExpr(`window.__TAURI__.core.invoke('vvh_window_control', { op: 'fullscreen' })`);
    await client.waitFor(`${label}退出全屏`, async () => !(await readSurface(client)).native.isFullscreen, 15000, 150);
  }
  surface = await readSurface(client);
  if (surface.native.isMaximized) {
    await client.evalExpr(`window.__TAURI__.core.invoke('vvh_window_control', { op: 'maximize' })`);
    await client.waitFor(`${label}退出最大化`, async () => !(await readSurface(client)).native.isMaximized, 15000, 150);
  }
  return waitForNativeWebViewGeometry(client, `${label}几何同步`, { normal: true });
}

async function setNormalWindowBounds(client, bounds, label = '设置普通窗框') {
  await waitForNativeWebViewGeometry(client, `${label}前几何同步`, { normal: true });
  const width = Number(bounds && bounds.width);
  const height = Number(bounds && bounds.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`${label}：width/height 必须是正数`);
  }
  const payload = { op: 'resize', width, height };
  await client.evalExpr(`window.__TAURI__.core.invoke('vvh_window_control', ${JSON.stringify(payload)})`);
  return waitForNativeWebViewGeometry(client, `${label}后几何同步`, { normal: true, timeout: 20000 });
}

module.exports = {
  SURFACE_EXPR,
  geometryDelta,
  readSurface,
  waitForNativeWebViewGeometry,
  restoreNormalWindow,
  setNormalWindowBounds,
};
