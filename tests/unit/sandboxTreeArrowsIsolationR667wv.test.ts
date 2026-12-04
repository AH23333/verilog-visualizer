import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wv：文件树方向键不再冒到画布', () => {
  const tree = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');
  const canvas = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('树根先 stopPropagation；画布方向键只看选中数、不辨来源按钮', () => {
    const at = tree.indexOf("if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;");
    const block = tree.slice(at, at + 700);
    expect(block).toMatch(/e\.preventDefault\(\);\s*\r?\n\s*e\.stopPropagation\(\);/);
    const canvasAt = canvas.indexOf("if (e.key.startsWith('Arrow')) {");
    expect(canvas.slice(canvasAt, canvasAt + 160)).not.toContain("closest?.('button");
  });
});
