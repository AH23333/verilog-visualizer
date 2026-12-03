/**
 * R667r（c40）：大纲行 Roving tabindex——一张清单只占一个 Tab 停靠点。
 *  旧形每行 button 缺省 tabIndex=0：Tab 要穿过全部符号，↑/↓ 在行间无反应。
 *  修形：roving tabStop＋↑/↓/Home/End 走位，Esc 回编辑器；焦点行有可见描边。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { outlineStep } from '../../src/app/outline';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667r ①：outlineStep 行间落点', () => {
  it('↑/↓ 两端夹住；Home/End 直取；未知键＝-1', () => {
    expect(outlineStep(3, 1, 'ArrowUp')).toBe(0);
    expect(outlineStep(3, 1, 'ArrowDown')).toBe(2);
    expect(outlineStep(3, 0, 'ArrowUp')).toBe(0);
    expect(outlineStep(3, 2, 'ArrowDown')).toBe(2);
    expect(outlineStep(3, 1, 'Home')).toBe(0);
    expect(outlineStep(3, 1, 'End')).toBe(2);
    expect(outlineStep(3, 1, 'ArrowLeft')).toBe(-1);
    expect(outlineStep(0, 0, 'ArrowDown')).toBe(-1);
  });

  it('current 越界时先夹回清单', () => {
    expect(outlineStep(3, -4, 'ArrowDown')).toBe(1);
    expect(outlineStep(3, 99, 'ArrowUp')).toBe(1);
  });
});

describe('R667r ②：OutlineView 接线（roving＋键走位＋焦点皮）', () => {
  it('行锚只留一个 tabIndex=0；↑↓/Home/End 与 Esc 接上', () => {
    const ov = read('src/app/OutlineView.tsx');
    expect(ov).toContain('tabIndex={i === tabStop ? 0 : -1}');
    expect(ov).toContain('onFocus={() => setTabStop(i)}');
    expect(ov).toContain('onKeyDown={(e) => onRowKey(e, i)}');
    expect(ov).toContain('const next = outlineStep(shown.length, i, e.key);');
    expect(ov).toContain("if (e.key === 'Escape')");
    expect(ov).toContain('focusActiveEditor();');
  });

  it('焦点行有可见描边（accent；⛔ 覆盖活动行底色）', () => {
    const css = read('src/app/ide.css');
    expect(css).toContain('.ide-outline-row:focus { outline: 1px solid var(--ide-accent); outline-offset: -1px; }');
  });
});
