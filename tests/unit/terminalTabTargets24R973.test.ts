import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R973：终端页签关闭与新建钮补到 24×24', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('关闭当前会话钮 24×24', () => {
    const block = css.slice(css.indexOf('.vv-term-tab-active-close {'), css.indexOf('.vv-term-tab-active-close:hover'));
    expect(block).toContain('width: 24px; height: 24px;');
    expect(block).not.toContain('width: 22px');
  });

  it('新建终端钮 24×24', () => {
    const block = css.slice(css.indexOf('.vv-term-tab-new {'), css.indexOf('.vv-term-tab-new:hover'));
    expect(block).toContain('width: 24px; height: 24px;');
    expect(block).not.toContain('width: 22px');
  });
});
