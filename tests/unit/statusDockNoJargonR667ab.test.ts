import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ab（c50）：状态栏角标不再念内部黑话。
 * 旧串「桌面版 · 命令闸已加载 · AI 后台待命」里的「命令闸」是宿主实现词，
 * 用户既看不懂也没有动作；角标只留壳别与 AI 桥接两段可读状态。
 */
describe('R667ab 状态栏去命令闸黑话', () => {
  const dock = read('src/lib/host/statusDock.ts');
  const en = read('src/i18n/en.ts');

  it('角标拼装只剩壳别与桥接', () => {
    expect(dock).not.toContain('命令闸');
    expect(dock).toContain('const parts: string[] = [shell, bridge];');
  });

  it('英文表不再保留命令闸词条', () => {
    expect(en).not.toContain('命令闸');
  });

  it('活闸期望同步为不含命令闸', () => {
    const gate = read('tests/r195-status-dock-gate.cjs');
    expect(gate).toContain("!b1.text.includes('命令闸')");
  });
});
