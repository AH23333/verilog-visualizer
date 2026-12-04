import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string =>
  readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667vd：沙盒 Esc 不再跨格清选中', () => {
  it('Esc 先过 pane 探针，光标不在本格不碰', () => {
    const s = src();
    const at = s.indexOf("if (e.key === 'Escape')");
    const block = s.slice(at, at + 260);
    expect(at).toBeGreaterThan(0);
    expect(block).toContain('if (!paneHereRef.current) return;');
    expect(block).toContain('if (menuOpenRef.current) { setMenu(null); return; }');
    expect(block).toContain('setSelection([]); setInnerCell(null);');
  });
});
