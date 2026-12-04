import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R824：F7 在对话框/模态前让路', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('画布与沙盒的 F7 监听都先排除 dialog/aria-modal 祖先', () => {
    for (const p of ['src/canvas/CanvasToolbar.tsx', 'src/components/SandboxToolbar.tsx']) {
      const s = read(p);
      expect(s).toContain("closest?.('[role=\"dialog\"], [aria-modal=\"true\"]')");
    }
  });
});
