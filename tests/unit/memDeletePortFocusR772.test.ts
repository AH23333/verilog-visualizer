import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R772：存储器删读写口后焦点有落点', () => {
  it('删口交下一口删除钮，全删光交加口钮', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("const deletePort = (kind: 'rd' | 'wr', i: number): void =>");
    expect(s).toContain('`[data-memports-${kind}="${next}"] [data-memports-del-${kind}]`');
    expect(s).toContain('onClick={() => deletePort(\'rd\', i)}');
    expect(s).toContain('onClick={() => deletePort(\'wr\', i)}');
  });
});
