import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const src = readFileSync(join(REPO, 'src/app/IdeShell.tsx'), 'utf8');
const en = readFileSync(join(REPO, 'src/i18n/en.ts'), 'utf8');

/** R667eb（c154）：部件绑定入口失败不再把裸 message 丢给通知。 */
describe('R667eb 部件绑定失败提示', () => {
  it('走 errorText 与固定句式', () => {
    expect(src).toContain("flashNote(`⚠ ${t('打开部件绑定失败：{msg}', { msg: errorText(e) })}`);");
    expect(src).not.toContain('flashNote(e instanceof Error ? e.message : String(e));');
    expect(en).toContain("'打开部件绑定失败：{msg}':");
  });
});
