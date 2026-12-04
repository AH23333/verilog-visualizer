import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wt：禅模式 Esc 让位输入法组合态', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

  it('禅模式捕获监听先让 imeComposing 再计票', () => {
    const at = src.indexOf("if (e.key !== 'Escape' || !zenRef.current) return;");
    const block = src.slice(at, at + 900);
    expect(at).toBeGreaterThan(-1);
    expect(block).toContain('if (imeComposing(e)) return;');
    expect(block.indexOf('imeComposing(e)')).toBeLessThan(block.indexOf('escUnclaimed()'));
  });
});
