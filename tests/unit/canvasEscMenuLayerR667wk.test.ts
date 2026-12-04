import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wk：画布 Esc 分层收菜单', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('菜单开着只关菜单；菜单关着才清选中', () => {
    expect(src).toContain('const menuOpenRef = useRef(false);');
    expect(src).toContain('menuOpenRef.current = menu !== null;');
    const at = src.indexOf("if (e.key === 'Escape')");
    const block = src.slice(at, at + 300);
    expect(block).toContain('if (menuOpenRef.current) { setMenu(null); return; }');
    expect(block).toContain('setSelection([]); setInnerCell(null); return;');
  });
});
