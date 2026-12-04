import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R855：Ctrl+Tab MRU 切换器在 280 档不再左右双裁', () => {
  const css = read('src/app/ide.css');

  it('320 地板与 560 上限都让视口减 8px 夹住', () => {
    const block = css.match(/\.ide-mru \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toContain('min-width: min(320px, calc(100vw - 8px));');
    expect(block).toContain('max-width: min(560px, calc(100vw - 8px));');
  });

  it('弹层仍是居中 mask，滚动与行内省略不丢', () => {
    const mask = css.match(/\.ide-mru-mask \{[\s\S]*?\n\}/)?.[0] ?? '';
    const row = css.match(/\.ide-mru-title \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(mask).toContain('justify-content: center;');
    expect(mask).toContain('position: fixed;');
    expect(row).toContain('text-overflow: ellipsis;');
    expect(row).toContain('min-width: 0;');
  });
});
