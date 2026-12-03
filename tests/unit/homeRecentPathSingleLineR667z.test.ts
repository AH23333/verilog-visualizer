import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667z（c48）：首页「最近工程」每颗工程名下方的整串路径原会折 3 行，
 * 把最近列表撑高。路径收成单行省略号，完整路径由 title 保留。
 */
describe('R667z 最近工程路径单行', () => {
  const home = read('src/app/Home.tsx');
  const css = read('src/app/ide.css');

  it('路径节点带完整路径 title', () => {
    expect(home).toMatch(/<span className="recent-path" title=\{r\}>\{r\}<\/span>/);
  });

  it('CSS 单行省略而非任意处换行', () => {
    const rule = css.match(/\.vv-welcome \.recent-path \{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('white-space: nowrap');
    expect(rule).toContain('text-overflow: ellipsis');
    expect(rule).toContain('overflow: hidden');
    expect(rule).not.toContain('overflow-wrap: anywhere');
  });
});
