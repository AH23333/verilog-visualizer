import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8');

describe('R667gr：存储器读写口下拉按口具名', () => {
  it('四个下拉带 rdN/wrN 前缀，避免每行都叫「时钟」', () => {
    const s = src();
    expect(s).toContain('aria-label={`${title} ${port}`}');
    expect(s).toContain('`rd${i}`');
    expect(s).toContain('`wr${i}`');
  });
});
