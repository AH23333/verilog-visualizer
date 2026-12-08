/**
 * UI 拉齐批 B29 闸：底面板最大化记忆——
 *  ① 档键与写档（toggle 两分支各写 '1'/'0'——⛔ 只记最大化不记还原＝永远回不去）；
 *  ② 铺档（初始读 '1'＝最大化＋高吃 PANEL_MAX——⛔ 态与高两张脸〔图标说最大化高却 200〕）；
 *  ③ 分家钉（「用户拖过的高」档只拖拽 up 写——最大化 toggle ⛔ 吃拖高档）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

describe('B29 ①：档键与写档', () => {
  it('档键在册＋toggle 两分支各写真值', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("const PANEL_MAX_STATE_KEY = 'vvh.wb.panelMaximized';");
    expect(shell).toContain("setPanelMaximized(true);\n      try { localStorage.setItem(PANEL_MAX_STATE_KEY, '1'); }");
    expect(shell).toContain("setPanelMaximized(false);\n      try { localStorage.setItem(PANEL_MAX_STATE_KEY, '0'); }");
  });
});

describe('B29 ②：铺档', () => {
  it("初始读 '1'＝最大化＋高吃 PANEL_MAX（态与高同拍——⛔ 两张脸）", () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("if (localStorage.getItem(PANEL_MAX_STATE_KEY) === '1') {");
    expect(shell).toContain('setPanelMaximized(true);\n        setPanelHeight(PANEL_MAX);');
  });
  it('铺档在高度铺档之后（最大化起窗高吃 PANEL_MAX——⛔ 被高度档盖回 200）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    const hIdx = shell.indexOf('setPanelHeight(clampPanel(v));');
    const mIdx = shell.indexOf("localStorage.getItem(PANEL_MAX_STATE_KEY) === '1'");
    expect(hIdx).toBeGreaterThan(0);
    expect(mIdx).toBeGreaterThan(hIdx);
  });
});

describe('B29 ③：分家钉', () => {
  it('「用户拖过的高」档只拖拽 up 写（toggle 最大化不吃拖高档）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    // toggle 段内⛔ PANEL_HEIGHT_KEY（写它的只有 onPanelResizeUp——最大化/还原不碰拖高档）
    const toggleSeg = shell.slice(shell.indexOf('const togglePanelMaximize'), shell.indexOf('const togglePanelMaximize') + 700);
    expect(toggleSeg).not.toContain('PANEL_HEIGHT_KEY');
    expect(shell, '拖拽 up 写高档（松手提交真值）').toContain('localStorage.setItem(PANEL_HEIGHT_KEY, String(Math.round(finalH)));');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
