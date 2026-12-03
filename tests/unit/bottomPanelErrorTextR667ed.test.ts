import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const src = readFileSync(join(REPO, 'src/app/BottomPanel.tsx'), 'utf8');

/** R667ed（c156）：底部面板的裸 why() 收口到共享错误文本。 */
describe('R667ed 底部面板错误文本', () => {
  it('本地 why() 退役，两处消费走 errorText', () => {
    expect(src).not.toContain('const why =');
    expect(src).toContain('setErr(errorText(e));');
    expect(src).toContain("t('没能写进剪贴板：{msg}', { msg: errorText(err) })");
  });
});
