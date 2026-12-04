import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8');

describe('R667ti：存储器编辑错误与输入框语义关联', () => {
  it('出错时 input 标 invalid 并指向错误句；错误句有稳定 id', () => {
    const s = src();
    expect(s).toContain('id="vv-mem-edit-error" role="alert"');
    expect(s).toMatch(/data-mem-input[\s\S]{0,260}?aria-invalid=\{err \? 'true' : undefined\}/);
    expect(s).toMatch(/data-mem-input[\s\S]{0,360}?aria-describedby=\{err \? 'vv-mem-edit-error' : undefined\}/);
  });

  it('⛔ 常挂 invalid（无错时必须是 undefined）', () => {
    const s = src();
    expect(s).not.toContain('aria-invalid="true"');
    expect(s).not.toContain('aria-describedby="vv-mem-edit-error"');
  });
});
