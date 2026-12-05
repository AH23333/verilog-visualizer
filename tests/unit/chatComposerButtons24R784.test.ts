import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R784：聊天头关闭钮与发送/停止补 24px', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('关闭钮是 24×24 且图标居中', () => {
    expect(s()).toMatch(/aria-label=\{t\('关闭'\)\} onClick=\{onClose\} style=\{\{ flex: 'none', width: 24, height: 24, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center'/);
  });

  it('发送与停止都带 minHeight: 24', () => {
    const src = s();
    expect(src).toMatch(/>\s*\{t\('发送'\)\}/);
    expect(src).toMatch(/flex: 'none', minHeight: 24, padding: '4px 12px'[\s\S]*?\{t\('发送'\)\}/);
    expect(src).toMatch(/flex: 'none', minHeight: 24, padding: '4px 12px'[\s\S]*?t\('停止'\)/);
  });
});
