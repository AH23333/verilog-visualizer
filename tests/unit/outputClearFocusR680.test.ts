import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R680：清空输出后焦点留在清空钮', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('空日志不是原生 disabled，而是 aria-disabled', () => {
    expect(source).toContain("aria-disabled={outLogShown === '' || undefined}");
    expect(source).not.toContain("disabled={outLogShown === ''}");
  });

  it('空日志点击短路，清空后按钮仍在焦点位', () => {
    expect(source).toContain("if (outLogShown === '') return;");
  });

  it('aria-disabled 与原生 disabled 同一灰态', () => {
    expect(css).toContain(".vv-bp-filter-sev[aria-disabled='true']");
  });
});
