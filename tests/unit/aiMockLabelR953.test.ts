import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const read = (rel: string) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

describe('R953 英文 AI 服务下拉与抬头翻罐头演示', () => {
  it('桌面 AI 面板与画布会话面板都过 mock 描述名词条', () => {
    const panel = read('src/app/AIPanel.tsx');
    const chat = read('src/canvas/ChatPanel.tsx');
    expect(panel).toContain("id === 'mock' ? t('罐头演示（mock）')");
    expect(chat).toContain("id === 'mock' ? t('罐头演示（mock）')");
    expect(chat).toContain('{backendLabel(r.id, r.label)}');
    expect(chat).not.toContain('{r.label}{r.available');
  });
});
