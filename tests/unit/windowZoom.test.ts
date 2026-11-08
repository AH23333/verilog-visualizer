/**
 * UI 拉齐批 B20 闸：窗口缩放——
 *  ① 档位算子（夹紧 [0.6,1.8]／步进 0.1／浮点毛边收位／重置）；
 *  ② 档读写（脏值回 1／写读闭环）＋应用（node 无 document＝静默⛔ 炸）；
 *  ③ 接线源码钉（命令带键位在册／ctx 三臂／启动铺档／i18n 复用键）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  clampZoom, stepZoom, readWindowZoom, writeWindowZoom, applyWindowZoom, registerZoomBackend,
  ZOOM_MIN, ZOOM_MAX, ZOOM_STEP,
} from '../../src/app/windowZoom';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  key: () => null,
  get length() { return store.size; },
};

beforeEach(() => { store.clear(); registerZoomBackend(null); delete (globalThis as { document?: unknown }).document; });

describe('B20 ①：档位算子', () => {
  it('夹紧上下帽＋步进格对齐（浮点毛边收位）', () => {
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(9)).toBe(ZOOM_MAX);
    expect(clampZoom(1.0000001)).toBe(1);
    expect(stepZoom(1, 1)).toBe(1 + ZOOM_STEP);
    expect(stepZoom(0.7, 1)).toBe(0.8);          // 0.7999999999999999 的浮点毛边收位
    expect(stepZoom(0.3, 1)).toBe(ZOOM_MIN);     // 越界入参＝夹回界内（0.3+0.1=0.4 仍出界→下限）
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX); // 到顶不再涨（⛔ 失控放大推没边）
    expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
  });
});

describe('B20 ②：档读写与应用', () => {
  it('缺档/脏值＝1（「没缩放」是唯一诚实缺席档）；写读闭环', () => {
    expect(readWindowZoom()).toBe(1);
    store.set('vvh.wb.windowZoom', '不是数字');
    expect(readWindowZoom()).toBe(1);
    store.set('vvh.wb.windowZoom', '99');
    expect(readWindowZoom()).toBe(ZOOM_MAX);   // 越界夹回（⛔ 读档失控）
    writeWindowZoom(1.3);
    expect(readWindowZoom()).toBe(1.3);
  });
  it('node 无 document＝应用静默（⛔ 炸环境）', () => {
    expect(() => applyWindowZoom(1.2)).not.toThrow();
  });
});

describe('B20 ③：接线源码钉', () => {
  it('命令带键位在册＋ctx 三臂＋启动铺档', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'window.zoomIn'");
    expect(defs).toContain("keybinding: { base: 'Mod+=' },");
    expect(defs).toContain("id: 'window.zoomOut'");
    expect(defs).toContain("keybinding: { base: 'Mod+-' },");
    expect(defs).toContain("id: 'window.zoomReset'");
    expect(defs).toContain("keybinding: { base: 'Mod+0' },");
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('windowZoomIn(): void;');
    expect(reg).toContain('windowZoomOut(): void;');
    expect(reg).toContain('windowZoomReset(): void;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '步进臂').toContain('const z = stepZoom(readWindowZoom(), 1); writeWindowZoom(z); applyWindowZoom(z);');
    expect(shell, '重置臂').toContain('writeWindowZoom(1); applyWindowZoom(1);');
    expect(shell, '启动铺档＋注册真 zoom 后端').toContain('registerZoomBackend(isDesktopShell() ? desktopSetZoom : null);');
    expect(shell, '启动铺档').toContain('applyWindowZoom(readWindowZoom());');
    const host = readFile('src/lib/host/desktop.ts');
    expect(host, '真 zoom 桥臂在册（Tauri webviewWindow.setZoom）').toContain('getCurrentWebviewWindow');
    expect(host, '权限未开＝回 false 兜底（开闸归 Rust 线在案）').toContain('allow-set-webview-zoom');
  });
  it('i18n 复用键在册（⛔ 二次添加）', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ["'放大':", "'缩小':", "'重置缩放':"]) {
      expect(en.includes(k), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

describe('B20 ④：真 zoom 后端优先（p89 T5/T6 根治——CSS zoom 只兜底）', () => {
  const fakeDoc = (): Record<string, string> => {
    const style: Record<string, string> = {};
    (globalThis as { document?: unknown }).document = { documentElement: { style } };
    return style;
  };
  const flush = async (): Promise<void> => { await new Promise((r) => setTimeout(r, 0)); };

  it('后端接管（回 true）＝CSS 层清干净（⛔ 双缩放）；z=1 复位同形', async () => {
    const style = fakeDoc();
    const calls: number[] = [];
    registerZoomBackend(async (z) => { calls.push(z); return true; });
    applyWindowZoom(1.5);
    await flush();
    expect(calls, '后端收到档位').toEqual([1.5]);
    expect(style.zoom, '真 zoom 接管＝CSS 清空（⛔ 双缩放）').toBe('');
    applyWindowZoom(1);
    await flush();
    expect(style.zoom, '复位＝CSS 清空').toBe('');
  });
  it('后端回 false（权限缺/桥不在）＝CSS 兜底照旧（两病残余在案——开闸归 Rust 线）', async () => {
    const style = fakeDoc();
    registerZoomBackend(async () => false);
    applyWindowZoom(1.5);
    await flush();
    expect(style.zoom, 'CSS 兜底＝1.5').toBe('1.5');
  });
  it('无后端（扩展壳/未注册）＝CSS 兜底照旧', () => {
    const style = fakeDoc();
    applyWindowZoom(1.4);
    expect(style.zoom).toBe('1.4');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
