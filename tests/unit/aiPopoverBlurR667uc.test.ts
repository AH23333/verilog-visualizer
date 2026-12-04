import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667uc：AI 会话浮层 Tab 走出即收', () => {
  it('浮层根在焦点真离开时 closePanel(false)，不抢已移走的焦点', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');
    const at = s.indexOf("id=\"vv-ai-thread-popover\"");
    const block = s.slice(at, at + 700);
    expect(block).toContain('onBlur={(e) => {');
    expect(block).toContain('if (next && e.currentTarget.contains(next)) return;');
    expect(block).toContain('closePanel(false);');
  });
});
