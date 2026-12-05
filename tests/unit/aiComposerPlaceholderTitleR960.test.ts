import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('R960：窄档 AI 输入框占位被裁，悬停能读全句', () => {
  it('画布聊天输入框的 title 与运行/空闲占位同句', () => {
    const s = read('src/canvas/ChatPanel.tsx');
    expect(s).toContain("placeholder={busy ? t('运行中…') : t('问点什么，或让它改代码…')}");
    expect(s).toContain("title={busy ? t('运行中…') : t('问点什么，或让它改代码…')}");
  });

  it('工作台 AI 输入框的 title 与浏览器禁用/正常占位同句', () => {
    const s = read('src/app/AIPanel.tsx');
    expect(s).toContain("placeholder={noHost ? t('浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。') : t('问点什么，或让它改代码…')}");
    expect(s).toContain("title={noHost ? t('浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。') : t('问点什么，或让它改代码…')}");
  });
});
