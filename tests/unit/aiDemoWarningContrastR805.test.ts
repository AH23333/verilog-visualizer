import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R805：演示模式警示文字对比度', () => {
  it('不再用 chrome-muted（#9d9d9d on #37373d＝4.36:1）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("data-workbench-ai-demo-warning style={{ marginTop: 4, padding: '5px 7px', color: 'color-mix(in srgb, var(--ide-chrome-fg) 84%, transparent)'");
  });
});
