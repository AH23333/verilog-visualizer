import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R758：IO 面板空态进入 live region', () => {
  it('输入/输出为空时的提示被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/items\.length === 0 && \(\s*<div role="status"/);
  });
});
