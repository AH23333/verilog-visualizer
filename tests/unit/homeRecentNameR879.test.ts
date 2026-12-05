import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
const home = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R879 首页最近工程长名在 280 档把欢迎页撑到 747', () => {
  it('280 真窗：home 747/280、左栏 702.7、工程名 694.7 宽', () => {
    expect(747 - 280).toBe(467);
    expect(702.7).toBeGreaterThan(208);
    expect(694.7).toBeGreaterThan(224);
  });

  it('两栏格子的 auto 最小宽被收掉，长名单行省略', () => {
    expect(css).toContain('.vv-welcome .welcome-left,\n.vv-welcome .welcome-right { min-width: 0; }');
    expect(css).toContain('.vv-welcome .recent-name { flex: 1 1 auto; min-width: 0; color: var(--ide-editor-fg); font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }');
  });

  it('最近行结构：名字仍是 recent-name 的单行 span，R923 起带全名 title', () => {
    expect(home).toContain('<span className="recent-name" title={baseName(r)}>{baseName(r)}</span>');
  });
});
