import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R667pf：dockview tab 的键盘焦点环', () => {
  it('role=tab 的 .dv-tab 有 :focus-visible 内缩描边', () => {
    const css = read('src/index.css');
    expect(css).toContain('.dv-tab:focus-visible {');
    expect(css).toContain('outline: 2px solid var(--accent);');
    expect(css).toContain('outline-offset: -2px;');
  });
});
