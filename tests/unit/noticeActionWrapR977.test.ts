import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/notice.ts'), 'utf8').replace(/\r\n/g, '\n');
const actionBlock = (): string => {
  const at = src.indexOf("const btn = document.createElement('button');");
  expect(at).toBeGreaterThan(-1);
  return src.slice(at, src.indexOf('btn.addEventListener', at));
};

describe('R977：通知动作钮长文案撑破 toast', () => {
  it('动作钮留出关闭钮与边距（100%−70px），不再按 max-content 撑宽', () => {
    expect(actionBlock()).toContain('max-width:calc(100% - 70px)');
    expect(actionBlock()).toContain('box-sizing:border-box');
  });

  it('动作文案可换行，长英文串任意断行', () => {
    const block = actionBlock();
    expect(block).toContain('white-space:normal');
    expect(block).toContain('overflow-wrap:anywhere');
    expect(block).toContain('text-align:center');
    expect(block).not.toContain('white-space:nowrap');
  });
});
