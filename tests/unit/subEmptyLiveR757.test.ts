import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R757：空子电路展开态进入 live region', () => {
  it('展开没有内部器件的子电路时「（空）」被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/<div role="status" style=\{\{ fontSize: 'var\(--fs-xs\)', color: 'var\(--text-muted\)' \}\}>\{t\('（空）'\)\}<\/div>/);
  });
});
