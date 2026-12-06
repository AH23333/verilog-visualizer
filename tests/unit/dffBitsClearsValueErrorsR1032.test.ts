import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1032：改位宽后撤掉以旧位宽为准的值输入错误', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('位宽输入改为清空全部错误', () => {
    expect(src).toContain('setBits(Math.trunc(Number(e.target.value) || 0)); clearAllError();');
    expect(src).toContain('const clearAllError = () => { setErr(\'\'); setInvalid(null); };');
  });

  it('值输入自身编辑仍只清自己的错误', () => {
    expect(src).toContain("onChange={(e) => { set(e.target.value.trim()); clearError(field); }}");
    expect(src).toContain('if (invalid !== field) return;');
  });

  it('位宽仍是 Apply 的第一道校验', () => {
    expect(src).toContain("if (bits < 1 || bits > 32) { showError('bits'");
  });
});
