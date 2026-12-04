/**
 * R856：标题栏菜单在窄档的两个硬点——
 * ① .tb-left 的 overflow-x:auto 会把 absolute 下拉整颗裁掉（280/320 开了看不见）；
 *    现在 portal 到标题栏根 + fixed，逃出裁剪。
 * ② 280 档 Edit 菜单右溢 32.6px；落点纯函数 clampMenuLeft 先右夹再左夹 4px。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeStatus: vi.fn(() => Promise.resolve({ projectRoot: '' })),
}));

import { clampMenuLeft } from '../../src/app/TitleBar';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R856：标题栏菜单窄档 portal 与水平夹紧', () => {
  it('clampMenuLeft：280 档 Edit 右溢翻回 276 内', () => {
    expect(clampMenuLeft(71, 241.6, 280)).toBeCloseTo(34.4, 1);
    expect(clampMenuLeft(71, 241.6, 320)).toBeCloseTo(71, 1);
    expect(clampMenuLeft(8, 241.6, 280)).toBeCloseTo(8, 1);
  });

  it('clampMenuLeft：触发钮出屏时仍留 4px 左边，菜单不反向出屏', () => {
    expect(clampMenuLeft(-100, 241.6, 280)).toBe(4);
    expect(clampMenuLeft(400, 241.6, 280)).toBeCloseTo(34.4, 1);
    expect(clampMenuLeft(71, 241.6, 280, 8)).toBeCloseTo(30.4, 1);
  });

  it('TitleBar：下拉 portal 到标题栏根，焦点全部 preventScroll', () => {
    const src = read('src/app/TitleBar.tsx');
    expect(src).toContain("import { createPortal } from 'react-dom';");
    expect(src).toContain('createPortal((');
    expect(src).toContain('barRef.current ?? document.body');
    expect(src).toContain('ref={barRef}');
    expect(src).toContain('focus({ preventScroll: true })');
    expect(src).toContain("window.addEventListener('scroll', place, true)");
  });

  it('CSS：下拉改 fixed，不再被 .tb-left 的 overflow 裁掉', () => {
    const css = read('src/app/ide.css');
    const block = css.match(/\.tb-dropdown \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toContain('position: fixed;');
    expect(block).not.toContain('position: absolute;');
  });
});
