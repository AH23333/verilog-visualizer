import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ws：会话浮层 Esc 让位输入法组合态', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('document 级 Esc 监听先让 imeComposing 再抢单', () => {
    const at = src.indexOf('const onKeyDown = (event: KeyboardEvent) => {');
    const block = src.slice(at, at + 320);
    expect(block).toContain("if (event.key !== 'Escape' || busy) return;");
    expect(block).toContain('if (imeComposing(event)) return;');
    expect(block.indexOf('imeComposing(event)')).toBeLessThan(block.indexOf('escBelongsTo(panelEscId)'));
  });
});
