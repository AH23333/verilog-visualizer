/**
 * R667f（c28）：右键菜单（ContextMenu 共享件）指针-键盘合流源码钉。
 *   ① 悬停启用项＝焦点跟行（旧形只上色、焦点钉首行⇒回车跑错项）。
 *   ② 选中皮 hover/focus 同源；鼠标离开但焦点仍在＝⛔ 抹黑。
 *   ③ Tab/Shift+Tab＝收单（旧形焦点可一路 Tab 出浮层而菜单照悬）。
 *   ④ 内联输入行 Tab＝提交并收单（旧形 stopPropagation 吞键，焦点出不去）。
 *   ⑤ 关单还焦开单前主人（既有臂，防回归）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const cm = stripComments(read('src/components/ContextMenu.tsx'));

describe('R667f ① 悬停启用项＝焦点跟行', () => {
  it('onMouseEnter 里先 focus 再上色（disabled 项⛔ 抢焦）', () => {
    const enter = cm.slice(cm.indexOf('onMouseEnter={(e) => {'), cm.indexOf('onMouseLeave={(e) => {'));
    expect(enter).toContain('if (!item.disabled) {');
    expect(enter).toContain('e.currentTarget.focus();');
    expect(enter).toContain('paintItem(e.currentTarget, item, true);');
  });
});

describe('R667f ② 选中皮 hover/focus 同源', () => {
  it('paintItem：on＝danger-muted/ide-list-hover，off＝transparent；字色三档', () => {
    expect(cm).toContain('const paintItem = (el: HTMLElement, item: ContextMenuItem, on: boolean): void => {');
    expect(cm).toContain("el.style.background = on ? (item.danger ? 'var(--danger-muted)' : 'var(--ide-list-hover)') : 'transparent';");
    expect(cm).toContain("item.danger ? 'var(--danger)' : item.disabled ? 'var(--text-muted)' : 'var(--text-secondary)'");
  });
  it('onFocus/onBlur 上/下皮；mouseLeave 焦点仍在＝不抹', () => {
    expect(cm).toContain('onFocus={(e) => paintItem(e.currentTarget, item, true)}');
    expect(cm).toContain('onBlur={(e) => paintItem(e.currentTarget, item, false)}');
    expect(cm).toContain('if (document.activeElement !== e.currentTarget) paintItem(e.currentTarget, item, false);');
  });
});

describe('R667f ③ Tab/Shift+Tab 收单', () => {
  it('onNav 先拦 Tab：preventDefault＋stopPropagation＋close', () => {
    const nav = cm.slice(cm.indexOf('const onNav'), cm.indexOf("document.addEventListener('keydown', onNav);"));
    const tab = nav.slice(nav.indexOf("if (e.key === 'Tab') {"), nav.indexOf("if (e.key !== 'ArrowDown'"));
    expect(tab, 'Tab 分支缺席').not.toBe('');
    expect(tab).toContain('e.preventDefault();');
    expect(tab).toContain('e.stopPropagation();');
    expect(tab).toContain('closeRef.current();');
  });
});

describe('R667f ④ 内联输入行 Tab＝提交并收单', () => {
  it('Tab 分支在 Enter 之后：preventDefault＋onCommit＋onClose', () => {
    const at = cm.indexOf("} else if (e.key === 'Tab') {");
    expect(at).toBeGreaterThan(-1);
    const tab = cm.slice(at, cm.indexOf("} else if (e.key === 'Escape')", at));
    expect(tab).toContain('e.preventDefault();');
    expect(tab).toContain('item.input!.onCommit((e.target as HTMLInputElement).value);');
    expect(tab).toContain('onClose();');
  });
});

describe('R667f ⑤ 关单还焦开单前主人（防回归）', () => {
  it('卸载清理 prev.focus（元素还在才还）', () => {
    expect(cm).toContain('if (prev && document.contains(prev)) prev.focus({ preventScroll: true });');
  });
});
