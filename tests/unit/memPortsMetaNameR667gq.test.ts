import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8');

describe('R667gq：存储器四个元数据输入框具名', () => {
  it('数据/地址位宽、字数、偏移都有 aria-label', () => {
    const s = src();
    for (const k of ['bits', 'abits', 'words', 'offset']) {
      expect(s).toContain(`data-memports-f="${k}" aria-label=`);
    }
  });
});
