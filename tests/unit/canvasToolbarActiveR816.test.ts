import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R816：画布工具条三颗激活态在独立页也用足对比', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('暂停/波形/输入三颗的兜底底色都是 #4f46e5', () => {
    expect(s()).toContain("background: simPaused ? 'var(--vscode-button-background, #4f46e5)' : 'transparent'");
    expect(s()).toContain("background: waveOpen ? 'var(--vscode-button-background, #4f46e5)' : 'transparent'");
    expect(s()).toContain("background: inputsOpen ? 'var(--vscode-button-background, #4f46e5)' : 'transparent'");
    expect(s()).not.toContain('var(--vscode-button-background, var(--accent))');
  });
});
