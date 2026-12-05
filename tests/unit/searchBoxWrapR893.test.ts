import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R893 侧栏搜索框窄档把三开关换行，输入框不再被挤成 34px', () => {
  it('搜索盒允许换行，顶部输入框以 120px 为伸缩基准', () => {
    const s = css();
    expect(s).toContain('.ide-search-box { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }');
    expect(s).toContain('.ide-search-box > .ide-search-input { flex-basis: 120px; }');
  });

  it('glob 列的两个输入保持 auto 基准，不把 120px 当高度撑高整列', () => {
    const s = css();
    const start = s.indexOf('.ide-search-input {');
    const base = s.slice(start, s.indexOf('.ide-search-box > .ide-search-input', start));
    expect(base).toContain('flex: 1 1 auto; min-width: 0; background: var(--ide-input);');
    expect(base).not.toContain('flex: 1 1 120px;');
  });

  it('开关组换到下一行后右对齐', () => {
    const s = css();
    expect(s).toContain(".ide-search-toggles { display: flex; gap: 2px; flex: none; margin-left: auto; }");
  });
});
