import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ak（c59）：编译留档来源句收短。
 * 旧句「上次会话的编译留档（非本轮编译）」把「非本轮」再解释一遍；
 * 摘要段已有「编译诊断 · 错误/警告」本轮读数，留档只需标来源。
 */
describe('R667ak 编译留档短句', () => {
  const canvas = read('src/canvas/CanvasApp.tsx');
  const en = read('src/i18n/en.ts');

  it('摘要只念「上次编译留档」', () => {
    expect(canvas).toContain("t('上次编译留档')");
    expect(canvas).not.toContain('上次会话的编译留档（非本轮编译）');
  });

  it('英文表同步，旧键不回流', () => {
    expect(en).toContain("'上次编译留档': 'Previous compile log'");
    expect(en).not.toContain('上次会话的编译留档（非本轮编译）');
  });
});
