import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8');

describe('R667uo：存储端口弹窗下拉后不再漏出逗号与开发注释', () => {
  it('option 映射后没有 JSX 文本尾巴', () => {
    const s = src();
    expect(s).toContain('<option key={o.value} value={o.value}>{t(o.label)}</option>)}');
    expect(s).not.toContain(')},// 动态键');
    expect(s).not.toContain('SHARED_VOCAB');
  });

  it('下拉选项文本仍走 t(o.label)', () => {
    expect(src()).toContain('{t(o.label)}');
  });
});
