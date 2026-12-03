import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ai（c57）：设置面板的保存说明只留去向。
 * 旧页脚「每改一项立即保存进…（与手动编辑同一份文件）；被拒绝的行会带上原因。」
 * 与编辑器设置段的「改动即刻生效；写进工程…（顶层平名——VS Code 自家形状）」两处重叠；
 * 拒绝原因本就贴在被拒行下。收成一句去处，删掉重复段。
 */
describe('R667ai 设置保存说明收口', () => {
  const panel = read('src/canvas/SettingsPanel.tsx');
  const en = read('src/i18n/en.ts');

  it('页脚只留去处', () => {
    expect(panel).toContain("t('改动即时保存到 .vscode/settings.json。')");
    expect(panel).not.toContain('每改一项立即保存进工程');
    expect(panel).not.toContain('与手动编辑同一份文件');
    expect(panel).not.toContain('被拒绝的行会带上原因');
  });

  it('编辑器设置段不再重复同一句', () => {
    expect(panel).not.toContain('改动即刻生效；写进工程的 .vscode/settings.json');
    expect(panel).not.toContain('顶层平名——VS Code 自家形状');
  });

  it('英文表同步收短并删旧键', () => {
    expect(en).toContain("'改动即时保存到 .vscode/settings.json。'");
    expect(en).not.toContain('改动即刻生效；写进工程的 .vscode/settings.json');
    expect(en).not.toContain('每改一项立即保存进工程');
  });
});
