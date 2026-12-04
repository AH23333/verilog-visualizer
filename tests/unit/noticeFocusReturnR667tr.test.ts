import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/notice.ts'), 'utf8');

describe('R667tr：toast 关闭后的焦点归位与 24px 命中尺寸', () => {
  it('关掉最后一颗后清栈并把焦点还给提示出现前的元素', () => {
    const s = src();
    expect(s).toContain('let returnFocus: HTMLElement | null = null;');
    expect(s).toContain('if (returnFocus?.isConnected) returnFocus.focus();');
    const emptyAt = s.indexOf('if (!items.length) {');
    const emptyArm = s.slice(emptyAt, emptyAt + 700);
    expect(emptyArm).toContain('node.remove()');
    expect(emptyArm).toContain('focusAfterToastRemoval(null)');
    expect(emptyArm).toContain('nodes.delete(id)');
  });

  it('还有别的提示时焦点落到下一颗关闭钮，⛔ 掉回 body', () => {
    const s = src();
    expect(s).toContain("remaining?.querySelector<HTMLElement>('[data-vv-notice-close]')");
    expect(s).toContain('if (nextClose) { nextClose.focus(); return; }');
    expect(s).toContain('if (removedHadFocus) focusAfterToastRemoval(alive.size ? box : null);');
  });

  it('动作钮与关闭钮都不小于 24×24', () => {
    const s = src();
    expect(s.match(/min-width:24px;min-height:24px/g)).toHaveLength(2);
  });
});
