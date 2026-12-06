import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R980：位宽方案弹窗对比度', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
  const source = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('填充按钮与焦点色分家，白字走按钮底色', () => {
    expect(css).toContain('--button-bg: var(--vscode-button-background, #4f46e5)');
    expect(css).toContain('--button-fg: var(--vscode-button-foreground, #fff)');
    expect(source).toContain("background: active ? 'var(--button-bg)' : 'var(--surface)'");
    expect(source).toContain("color: active ? 'var(--button-fg)' : 'var(--text)'");
    expect(source).toContain("background: 'var(--button-bg)', color: 'var(--button-fg)'");
  });

  it('结果行用次级文字色，端口说明不再叠 0.8 透明度', () => {
    expect(source).toContain("color: 'var(--text-secondary)'");
    expect(source).toContain('data-bus-result=""');
    expect(source).not.toContain('opacity: .8');
  });
});
