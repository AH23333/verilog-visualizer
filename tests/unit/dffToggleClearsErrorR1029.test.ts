import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1029：关掉端口时撤掉指向已卸载值输入的错误', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('端口开关的 onChange 在关掉且错误正指该值时清错', () => {
    expect(src).toContain('if (!checked && c.valueKey && invalid === c.valueKey) clearError(c.valueKey);');
  });

  it('清错只针对该端口的值字段，不误清位宽/初值错误', () => {
    expect(src).toContain('const checked = e.target.checked;');
    expect(src).toContain('setOn((s) => ({ ...s, [c.key]: checked }));');
    expect(src).toContain('invalid === c.valueKey');
  });

  it('值输入仍随端口关闭卸载', () => {
    expect(src).toContain('{c.valueKey && on[c.key] && (');
  });
});
