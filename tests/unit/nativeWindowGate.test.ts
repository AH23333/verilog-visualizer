import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { geometryDelta, setNormalWindowBounds } = require('../../tests/_nativeWindow.cjs') as {
  geometryDelta: (surface: unknown, tolerance?: number) => { ok: boolean; expected?: { width: number; height: number } };
  setNormalWindowBounds: (client: unknown, bounds: { width: number; height: number }, label?: string) => Promise<unknown>;
};
const ROOT = resolve(__dirname, '../..');
const read = (file: string) => readFileSync(resolve(ROOT, file), 'utf8');
const helper = read('tests/_nativeWindow.cjs');

const surface = (nativeWidth: number, nativeHeight: number, viewportWidth: number, viewportHeight: number, scaleFactor = 1) => ({
  native: { innerSize: { width: nativeWidth, height: nativeHeight }, scaleFactor, isMaximized: false, isFullscreen: false },
  viewport: { innerWidth: viewportWidth, innerHeight: viewportHeight },
});

describe('native window geometry gate', () => {
  it('rejects the maximized-native/small-WebView split', () => {
    const delta = geometryDelta(surface(1920, 1199, 1280, 800));
    expect(delta.ok).toBe(false);
    expect(delta.expected).toEqual({ width: 1920, height: 1199 });
  });

  it('accepts synchronized geometry and converts physical pixels by scale factor', () => {
    expect(geometryDelta(surface(1920, 1199, 1920, 1199)).ok).toBe(true);
    expect(geometryDelta(surface(2560, 1600, 1280, 800, 2)).ok).toBe(true);
  });

  it('passes resize dimensions to the native command as an object, not a JSON string', async () => {
    const invoked: unknown[][] = [];
    const synced = surface(1280, 800, 1280, 800);
    const client = {
      waitFor: async () => undefined,
      sleep: async () => undefined,
      evalExpr: async (expression: string) => {
        if (expression.includes('window.__TAURI__.core.invoke')) {
          await runInNewContext(expression, {
            window: {
              __TAURI__: {
                core: {
                  invoke: async (...args: unknown[]) => { invoked.push(args); },
                },
              },
            },
          });
          return undefined;
        }
        return synced;
      },
    };

    await setNormalWindowBounds(client, { width: 1280, height: 800 }, 'unit resize');
    expect(invoked).toEqual([['vvh_window_control', { op: 'resize', width: 1280, height: 800 }]]);
  });

  it('fails closed when native or viewport measurements are missing', () => {
    expect(geometryDelta({ native: {}, viewport: { innerWidth: 1280, innerHeight: 800 } }).ok).toBe(false);
    expect(geometryDelta(surface(1920, 1199, 1920, 1199, 0)).ok).toBe(false);
  });

  it('all native gates use the shared guarded window path instead of direct bounds writes', () => {
    expect(helper).not.toContain("Browser.setWindowBounds");
    for (const file of [
      'tests/p96-ai-sandbox-roundtrip-real-gate.cjs',
      'tests/p101-ai-closure-real-gate.cjs',
      'tests/r-ai-composer-gate.cjs',
    ]) {
      const source = read(file);
      expect(source, file).toContain("require('./_nativeWindow.cjs')");
      expect(source, file).not.toContain("send('Browser.setWindowBounds'");
      expect(source, file).toContain('waitForNativeWebViewGeometry');
    }
  });

  it('normal bounds are written through the native owner only after normal-state and geometry preconditions', () => {
    const restoreStart = helper.indexOf('async function restoreNormalWindow');
    const start = helper.indexOf('async function setNormalWindowBounds');
    const body = helper.slice(start, helper.indexOf('module.exports', start));
    expect(restoreStart).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(restoreStart);
    expect(body.indexOf("waitForNativeWebViewGeometry(client, `${label}前几何同步`, { normal: true })")).toBeLessThan(body.indexOf('client.evalExpr('));
    expect(body).toContain("op: 'resize'");
    expect(body).toContain("invoke('vvh_window_control'");
    const restore = helper.slice(restoreStart, start);
    expect(restore.indexOf("op: 'fullscreen'")).toBeLessThan(restore.indexOf("op: 'maximize'"));
  });

  it('native resize is implemented by the Tauri window command, not Chromium browser bounds', () => {
    const rust = read('src-tauri/src/main.rs');
    expect(rust).toContain('"resize" =>');
    expect(rust).toMatch(/\.set_size\(\s*tauri::LogicalSize::new\(width, height\)\)/);
  });

  it('does not grant WebView resize permissions just to support native tests', () => {
    const capabilities = JSON.parse(read('src-tauri/capabilities/default.json')) as { permissions: string[] };
    expect(capabilities.permissions).not.toContain('core:window:allow-set-size');
  });
});
