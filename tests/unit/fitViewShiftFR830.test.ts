import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R830：适应窗口 Shift+F 从菜单口号变真键', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('画布与沙盒的全局键盘面都接住 Shift+F 并调 fit', () => {
    const canvas = read('src/canvas/CanvasApp.tsx');
    expect(canvas).toContain("e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f'");
    expect(canvas).toContain('canvasRef.current?.fitToWindow()');
    const sandbox = read('src/components/SandboxCanvas.tsx');
    expect(sandbox).toContain("e.shiftKey && !mod && !e.altKey && k === 'f'");
    expect(sandbox).toContain('zoomToFit(); return;');
  });
});
