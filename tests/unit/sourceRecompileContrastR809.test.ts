import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R809：独立页重新编译钮在 accent 底上用足对比', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('兜底底色从 #6366f1 换成 #4f46e5（白字 ≥ 4.5:1）', () => {
    expect(s()).toContain("background: 'var(--vscode-button-background, #4f46e5)'");
    expect(s()).not.toContain("background: 'var(--vscode-button-background, var(--accent))'");
  });
});
