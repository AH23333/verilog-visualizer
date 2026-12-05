import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R966：资源管理器树行不小于 24px 命中目标', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
  const tree = readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('树行高度与 line-height 都抬到 24px，22px 旧形不再回潮', () => {
    const block = css.slice(css.indexOf('.ide-node {'), css.indexOf('.ide-node:hover'));
    expect(block).toContain('line-height: 24px;');
    expect(block).toContain('height: 24px;');
    expect(block).not.toContain('height: 22px;');
    expect(block).not.toContain('line-height: 22px;');
  });

  it('虚拟化 rowHeight 与行盒同步为 24px', () => {
    expect(tree).toContain('rowHeight={24} indent={16}');
    expect(tree).not.toContain('rowHeight={22}');
  });
});
