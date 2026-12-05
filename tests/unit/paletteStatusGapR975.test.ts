import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
const seg = (anchor: string, len: number): string => {
  const at = css.indexOf(anchor);
  expect(at).toBeGreaterThan(-1);
  return css.slice(at, at + len);
};

describe('R975：命令面板在 360 高视口不再压住状态栏', () => {
  it('根帽留出顶部 12vh 与底部 28px（状态栏 24＋4 空隙）', () => {
    expect(seg('.vv-palette, [cmdk-root]', 320)).toContain('calc(100vh - 12vh - 28px)');
  });

  it('根与 main 纵向 flex，清单吃剩余高，页脚不再被裁', () => {
    expect(seg('.vv-palette, [cmdk-root]', 560)).toContain('display: flex; flex-direction: column;');
    expect(seg('.vv-palette-main', 160)).toContain('display: flex; flex-direction: column;');
    expect(seg('.vv-palette-main', 160)).toContain('min-height: 0');
    expect(seg('.vv-palette [cmdk-list]', 180)).toContain('flex: 1 1 auto; min-height: 0');
  });
});
