import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667w（c45）：编译画布工具条单行化。
 * 旧形 7 颗按钮没有 nowrap，被 flex 挤到一行只剩半个词，全部竖排（43px 高）。
 * 新形：按钮不换行、不收缩，间距 6px、左右内边距 8px，当前宽度下整行放下。
 */
describe('R667w 画布工具条单行化', () => {
  const toolbar = read('src/canvas/CanvasToolbar.tsx');

  it('按钮统一 nowrap + 不收缩', () => {
    expect(toolbar).toMatch(/const FIT = \{ whiteSpace: 'nowrap', flexShrink: 0(?:, minHeight: 24)? \} as const;/);
    for (const tid of ['source-recompile', 'sim-pause-toggle', 'sim-step', 'wave-toggle', 'io-panel-toggle', 'copy-sandbox']) {
      const at = toolbar.indexOf(`data-testid="${tid}"`);
      expect(at, `${tid} 锚还在`).toBeGreaterThan(-1);
      expect(toolbar.slice(at, at + 520), `${tid} 吃 FIT`).toContain('...FIT');
    }
    const exportAt = toolbar.indexOf('data-tool="export"');
    expect(exportAt).toBeGreaterThan(-1);
    expect(toolbar.slice(exportAt, exportAt + 420), '导出钮吃 FIT').toContain('...FIT');
  });

  it('间距与内边距收口，当前宽度不横滚', () => {
    expect(toolbar).toContain("gap: 6, flexWrap: 'nowrap'");
    expect(toolbar).toContain("padding: '4px 8px'");
  });
});
