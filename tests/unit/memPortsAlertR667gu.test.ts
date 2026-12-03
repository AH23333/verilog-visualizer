import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8');

describe('R667gu：存储端口校验失败实时播报', () => {
  it('底栏错误区有错时是 alert', () => {
    const s = src();
    expect(s).toContain("role={err ? 'alert' : undefined}");
    expect(s).toContain("aria-live={err ? 'assertive' : undefined}");
  });
});
