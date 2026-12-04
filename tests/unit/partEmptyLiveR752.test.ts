import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R752：部件空态进入 live region', () => {
  it('删掉最后一个部件后，说明文字被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/gates\.length === 0 && \(\s*<div role="status"/);
  });
});
