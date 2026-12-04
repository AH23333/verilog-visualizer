import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oe：DRC 告警活区只包计数，问题行为同级', () => {
  it('alert 落在计数标题上，可定位的问题行不在活区内', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');
    const i = src.indexOf('处非法连接');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i - 240, i + 900);
    expect(block).toContain('<div role="alert"');
    expect(block).not.toContain('role="alert" style={{ marginTop: 8');
    expect(block.indexOf('role="button"')).toBeGreaterThan(block.indexOf('处非法连接'));
  });
});
