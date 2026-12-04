/**
 * R667i（c31）：面包屑键盘 Roving tabindex——四罪四修。
 *  ① 深路径每段都进 Tab 序：Tab 要按 N 次才穿过面包屑（VS Code 整条＝一个停靠点）；
 *  ② ←/→ 不认：段间没法用方向键走，只能反复 Tab/Shift+Tab；
 *  ③ Esc 不认：焦点钉在段上，回不到编辑器；
 *  ④ 键盘焦点无皮：深色底上只有浏览器默认框（或认不出在哪一段）。
 * 修形：目录段＋符号段一条 roving 链（只有一个 tabIndex=0）；←/→ 首尾环、Home/End 两端、
 *      ↓ 开当前段、Esc 还焦编辑器；`crumbStep` 纯函数判落点；`:focus-visible` 上选中皮。
 * 尺法：crumbStep 行为级（真 import 真跑）＋源码/CSS 钉（焦点真臂见桌面幕验）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { crumbStep } from '../../src/app/Breadcrumbs';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667i ①：crumbStep（Roving 落点）', () => {
  it('空链＝-1', () => {
    expect(crumbStep(0, 0, 'ArrowRight')).toBe(-1);
    expect(crumbStep(0, 0, 'Home')).toBe(-1);
  });

  it('←/→ 首尾成环', () => {
    expect(crumbStep(3, 0, 'ArrowRight')).toBe(1);
    expect(crumbStep(3, 1, 'ArrowRight')).toBe(2);
    expect(crumbStep(3, 2, 'ArrowRight')).toBe(0);
    expect(crumbStep(3, 0, 'ArrowLeft')).toBe(2);
    expect(crumbStep(3, 2, 'ArrowLeft')).toBe(1);
  });

  it('Home/End 直取两端', () => {
    expect(crumbStep(3, 2, 'Home')).toBe(0);
    expect(crumbStep(3, 0, 'End')).toBe(2);
  });

  it('单停点：方向键回自己（⛔ -1 当成无动作）', () => {
    expect(crumbStep(1, 0, 'ArrowRight')).toBe(0);
    expect(crumbStep(1, 0, 'ArrowLeft')).toBe(0);
  });

  it('不归我＝-1（Enter/Tab/Esc 不被这条吞）', () => {
    expect(crumbStep(3, 1, 'Enter')).toBe(-1);
    expect(crumbStep(3, 1, 'Tab')).toBe(-1);
    expect(crumbStep(3, 1, 'Escape')).toBe(-1);
  });
});

describe('R667i ②：Breadcrumbs 接线钉', () => {
  const bc = read('src/app/Breadcrumbs.tsx');

  it('目录段＋符号段一条链：只有一个 tabIndex=0', () => {
    expect(bc).toContain('const dirStops = Math.max(0, segs.length - 1);');
    expect(bc).toContain('const stopCount = dirStops + (hasSymbol ? 1 : 0);');
    expect(bc, '目录段 roving').toContain('tabIndex={i === tabStop ? 0 : -1}');
    expect(bc, '符号段接在目录段后面').toContain('tabIndex={tabStop === dirStops ? 0 : -1}');
    expect(bc).toContain('ref={(el) => { btnRefs.current[i] = el; }}');
  });

  it('←/→/Home/End 走 crumbStep；↓ 开段；Esc 还焦编辑器', () => {
    expect(bc).toContain('const next = crumbStep(stopCount, idx, e.key);');
    expect(bc).toContain("if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.click(); return; }");
    expect(bc).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); focusActiveEditor(); }");
    expect(bc, '焦点进段＝tabStop 跟上（Tab 回来后停在这段）').toContain('onFocus={() => setTabStop(i)}');
    expect(bc).toContain('onFocus={() => setTabStop(dirStops)}');
  });

  it('路径变短＝tabStop 夹回链内（⛔ 停在已消失的段上）', () => {
    expect(bc).toContain('setTabStop((prev) => (prev >= stopCount ? Math.max(0, stopCount - 1) : prev));');
  });
});

describe('R667i ③：焦点皮（CSS）', () => {
  const css = read('src/app/ide.css');
  it('focus-visible 有选中皮（⛔ 只剩浏览器默认框）', () => {
    expect(css).toMatch(/\.vv-crumbs-btn:focus-visible\s*\{[^}]*outline:\s*1px solid var\(--ide-accent/s);
    expect(css).toMatch(/\.vv-crumbs-btn:focus-visible\s*\{[^}]*background:\s*var\(--ide-list-hover\)/s);
  });
});
