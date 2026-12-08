import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667al（c60）：首页示例行单行。
 * 旧形把「（行为级，带时钟）」等括注一起塞在 236px 行里，标题折 2–3 行、行高 29/48/67 不等。
 * 现形＝短标题单行省略＋档名右侧让位，完整标题进 title。
 */
describe('R667al 首页示例行单行', () => {
  const home = read('src/app/Home.tsx');
  const css = read('src/app/ide.css');

  it('短标题只去末尾括注，完整标题仍在 title', () => {
    expect(home).toContain('const shortExampleTitle = (title: string) => title.replace(');
    expect(home).toContain("className=\"wrow wrow-example\"");
    expect(home).toContain('<span className="wrow-label">{shortExampleTitle(t(e.title))}</span>');
    expect(home).toContain('title={`${t(e.title)} · ${t(e.description)}`}');
  });

  it('标题单行省略，档名可让位', () => {
    expect(css).toContain('.vv-welcome .wrow-label { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }');
    expect(css).toContain('.vv-welcome .wrow-example .d { flex: 0 1 auto; min-width: 0; padding-left: 8px; overflow: hidden; text-overflow: ellipsis; }');
  });
});
