import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wq：画布消费 Esc 后断冒泡', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('pane 门控与模态让路之后才 preventDefault/stopPropagation', () => {
    const at = src.indexOf("if (e.key === 'Escape')");
    const block = src.slice(at, at + 700);
    expect(block).toContain('if (!paneHereRef.current) return;');
    expect(block).toMatch(/e\.preventDefault\(\);\s*\r?\n\s*e\.stopPropagation\(\);/);
    expect(block).toContain('if (menuOpenRef.current) { setMenu(null); return; }');
  });
});
