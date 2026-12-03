import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ad（c52）：设置面板「审计通道」不再写实现说明。
 * 旧形在目录/丢行/待写入三读数下追加「（桌面版逐条直写，"待写入"通常显示 0）」——
 * 这是开发口径；用户要读的是三颗事实，不是为什么通常是 0。
 */
describe('R667ad 审计通道去实现说明', () => {
  const panel = read('src/canvas/SettingsPanel.tsx');
  const en = read('src/i18n/en.ts');

  it('设置面板不再渲染这句括号', () => {
    expect(panel).not.toContain('桌面版逐条直写');
  });

  it('英文表不再保留该词条', () => {
    expect(en).not.toContain('桌面版逐条直写');
  });
});
