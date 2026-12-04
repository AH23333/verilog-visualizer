import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R770：存储器新增读写口后焦点落到新口', () => {
  it('addPort 聚焦新口第一个下拉，两颗加口钮 24px', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('const addPort = (kind: \'rd\' | \'wr\'): void =>');
    expect(s).toContain('`[data-memports-${kind}="${next}"] select`');
    expect((s.match(/data-memports-add-(rd|wr)="" style=\{\{ marginLeft: 8, minHeight: 24,/g) ?? []).length).toBe(2);
  });
});
