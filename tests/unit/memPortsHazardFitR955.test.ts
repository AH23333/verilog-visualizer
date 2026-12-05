import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const read = (rel: string) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

describe('R955 英文同址读写下拉在窄档收进弹窗', () => {
  it('label/select 都允许收缩，并把当前选项全文挂 title', () => {
    const src = read('src/components/MemPortsModal.tsx');
    expect(src).toContain('maxWidth: \'100%\', minWidth: 0');
    expect(src).toContain("title={'transparent' in p ? t('同址写：透明（读到新值）') : 'collision' in p ? t('同址写：冲突（输出 x）') : t('同址写：读到旧值')}");
  });
});
