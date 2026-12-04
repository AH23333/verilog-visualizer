import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wl：画布 Esc 让位模态', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('对话框/aria-modal 内的 Esc 不碰画布选中', () => {
    const at = src.indexOf("if (e.key === 'Escape')");
    const block = src.slice(at, at + 520);
    expect(block).toContain('closest?.(\'[role="dialog"], [aria-modal="true"]\')');
    expect(block).toContain('if (menuOpenRef.current) { setMenu(null); return; }');
    expect(block).toContain('setSelection([]); setInnerCell(null); return;');
  });
});
