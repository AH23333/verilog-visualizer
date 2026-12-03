import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8');

/** R667ee（c157）：剪贴板写失败四处（含底部面板）统一结构化句式。 */
describe('R667ee 剪贴板失败文本', () => {
  for (const file of [
    'src/app/ExplorerOps.tsx',
    'src/app/KeybindingsView.tsx',
    'src/app/TabMenu.tsx',
  ]) {
    it(`${file} 走带占位符的句式`, () => {
      const src = read(file);
      expect(src).toContain("t('没能写进剪贴板：{msg}', { msg: errorText(e) })");
      expect(src).not.toContain("t('没能写进剪贴板：') + why(e)");
    });
  }
});
