import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ae（c53）：AI 配置行的密钥状态只念事实。
 * 旧串「密钥已设（安全保存）」把「安全保存」这颗保证挂在状态后面；
 * 用户要看的是设没设，保存方式不是这一行的信息。
 */
describe('R667ae AI 密钥状态去保证语', () => {
  const panel = read('src/app/AIPanel.tsx');
  const en = read('src/i18n/en.ts');

  it('面板只念「密钥已设」', () => {
    expect(panel).toContain("t('密钥已设')");
    expect(panel).not.toContain('密钥已设（安全保存）');
  });

  it('英文表同步', () => {
    expect(en).toContain("'密钥已设': 'Key set'");
    expect(en).not.toContain('密钥已设（安全保存）');
  });
});
