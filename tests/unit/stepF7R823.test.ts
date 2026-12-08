import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R823：单步 F7 承诺兑现（画布＋沙盒）', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('两处单步钮挂 F7，并各有一颗只在暂停态生效的 window 捕获监听', () => {
    for (const p of ['src/canvas/CanvasToolbar.tsx', 'src/components/SandboxToolbar.tsx']) {
      const s = read(p);
      expect(s).toContain('aria-keyshortcuts="F7"');
      expect(s).toContain("e.key !== 'F7'");
      // UI-34：捕获阶段独占，避免全局 canvas.simStep 再广播一次（按一次走两拍）。
      expect(s).toContain("window.addEventListener('keydown', onF7, true)");
      expect(s).toContain("window.removeEventListener('keydown', onF7, true)");
      expect(s).toContain('e.stopImmediatePropagation();');
    }
    expect(read('src/canvas/CanvasToolbar.tsx')).toContain('if (!simPaused) return;');
    expect(read('src/components/SandboxToolbar.tsx')).toContain('if (running) return;');
  });
});
