import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R981：存储器/状态机弹窗强调色对比度', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
  const mem = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const fsm = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('强调文字走 link 令牌，不再拿焦点色当文字色', () => {
    expect(css).toContain('--link: var(--vscode-textLink-foreground, #818cf8)');
    expect((mem.match(/border: '1px solid var\(--link\)'/g) ?? []).length).toBe(2);
    expect((mem.match(/color: 'var\(--link\)'/g) ?? []).length).toBe(2);
    expect(fsm).toContain("color: 'var(--link)'");
    expect(fsm).toContain("border: '1px solid var(--link)'");
  });

  it('应用钮走填充按钮令牌', () => {
    expect(mem).toContain("background: 'var(--button-bg)', color: 'var(--button-fg)'");
    expect(fsm).toContain("background: 'var(--button-bg)', color: 'var(--button-fg)'");
  });
});
