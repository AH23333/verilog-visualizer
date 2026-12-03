import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const src = readFileSync(join(REPO, 'src/app/AIPanel.tsx'), 'utf8');

/** R667ea（c153）：重新生成失败的两条路必须同一句、同一套错误文本。 */
describe('R667ea 重新生成失败提示同源', () => {
  it('两处都走 errorText，⛔ 再裸取 e.message / String(e)', () => {
    expect(src.match(/编辑\/重新生成失败：\{msg\}', \{ msg: errorText\(e, 200\) \}/g)).toHaveLength(3);
    expect(src).not.toContain('e.message ?? t(\'编辑/重新生成失败\')');
  });
});
