import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lj：问题组头补管辖域', () => {
  it('组头 aria-controls 指向本组行容器', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');
    expect(s).toContain('{groups.map((g, gi) => {');
    expect(s).toContain('aria-controls={collapsed ? undefined : `vv-bp-group-${gi}`}');
    expect(s).toContain('id={`vv-bp-group-${gi}`}');
  });
});
