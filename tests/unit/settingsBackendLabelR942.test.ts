/** R942：英文设置页 AI 服务行仍露「罐头演示（mock）」，且当前标记用中文全角括号。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

describe('R942：设置页 AI 服务名本地化', () => {
  it('后端描述名过 t()，当前标记吃整颗词条而非手拼全角括号', () => {
    const tsx = read('src/canvas/SettingsPanel.tsx');
    expect(tsx).toContain("t(r.label)");
    expect(tsx).not.toMatch(/（\{t\('当前'\)\}）/);
    expect(tsx).toContain("t('（当前）')");
  });

  it('英文表收「罐头演示（mock）」，动态键已登记白名单', () => {
    expect(read('src/i18n/en.ts')).toContain("'罐头演示（mock）': 'Canned demo (mock)'");
    expect(read('src/i18n/index.ts')).toContain("'罐头演示（mock）'");
  });
});
