import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667an 首页工程卡文件名单行', () => {
  it('卡片标题带完整 title，样式单行省略', () => {
    const home = read('src/app/Home.tsx');
    expect(home).toContain('<b className="t" title={title}>{baseName(title)}</b>');
    const css = read('src/app/ide.css');
    expect(css).toContain('.vv-welcome a.card b.t { display: block; min-width: 0;');
    expect(css).toContain('white-space: nowrap; overflow: hidden; text-overflow: ellipsis;');
  });
});
