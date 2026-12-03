import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8');

describe('R667jw：寄存器极性下拉具名', () => {
  it('每个控制行的极性 select 有「名称 极性」', () => {
    expect(src()).toContain("aria-label={t('{name} 极性', { name: t(c.name) })}");
  });
});
