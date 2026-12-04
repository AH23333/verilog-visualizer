import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ok：通知行的级别改读屏前缀，不再给 li 挂无效 aria-label', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('li 不再用 aria-label，级别由 sr-only 前缀承担', () => {
    const i = src.indexOf('data-workbench-notice-row');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 500);
    expect(block).not.toContain('aria-label=');
    expect(block).toContain('className="vv-sr-only"');
    expect(block).toContain("t('{level}：'");
  });

  it('视觉隐藏类在册', () => {
    expect(css).toContain('.vv-sr-only {');
  });
});
