import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R900：DFF 两条全局复选框 label 只有 19px 高', () => {
  it('「使能也管住同步复位」与「不要 D 端口」label 都垫到 24px', () => {
    const s = source();
    const padded = s.match(/style=\{\{ display: 'flex', alignItems: 'center', gap: 5, minHeight: 24, cursor: 'pointer' \}\}/g) ?? [];
    expect(padded.length).toBe(2);
    expect(s).toContain("data-dffports-row=\"enable_srst\"");
    expect(s).toContain("data-dffports-row=\"no_data\"");
  });
});
