import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R725：ChatPanel 收起配置后焦点回输入框', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('收起钮卸载前把焦点交给 composer 输入框', () => {
    expect(read()).toContain('requestAnimationFrame(() => composerInputRef.current?.focus())');
  });

  it('输入框挂上稳定 ref，不靠 aria-label 文案抓人', () => {
    const s = read();
    expect(s).toContain('const composerInputRef = useRef<HTMLInputElement>(null);');
    expect(s).toMatch(/ref=\{composerInputRef\}\s+data-chat-composer-input\s+aria-label=\{t\('消息'\)\}/);
  });
});
