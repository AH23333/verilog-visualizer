import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R965：命令面板行不小于 24px 命中目标', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
  const source = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('行高由 22px 固定值改为 24px 下限，空态行仍可撑高', () => {
    const block = css.slice(css.indexOf('.vv-palette [cmdk-item] {'), css.indexOf('.vv-palette [cmdk-item][data-selected=true]'));
    expect(block).toContain('min-height: 24px');
    expect(block).not.toContain('height: 22px');
    expect(css).toContain('.vv-palette [cmdk-item].vv-palette-empty-item { padding: 12px;');
  });

  it('PageUp/PageDown 的行高兜底与 CSS 同步为 24px', () => {
    expect(source).toContain('const rowH = rowEl ? rowEl.getBoundingClientRect().height : 24;');
    expect(source).not.toContain('getBoundingClientRect().height : 22');
  });
});
