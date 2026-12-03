import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8');

describe('R667gl：寄存器位宽/初值输入框有独立名', () => {
  it('两个输入都有 aria-label，不靠相邻文本碰运气', () => {
    const s = src();
    expect(s).toContain('data-dffports-f="bits" aria-label={t(\'位宽\')}');
    expect(s).toContain('data-dffports-f="initial" aria-label={t(\'输出初值\')}');
  });
});
