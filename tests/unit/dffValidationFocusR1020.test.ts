import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1020：寄存器端口窗校验失败点名出错输入', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('校验失败记下字段，并在下一帧把焦点送回该输入、滚进正文可视区', () => {
    expect(source).toContain("type InvalidField = 'bits' | 'initial' | 'arst_value' | 'srst_value'");
    expect(source).toContain('const [invalid, setInvalid] = useState<InvalidField | null>(null);');
    expect(source).toContain('const showError = (field: InvalidField, msg: string, ref: RefObject<HTMLInputElement | null>) => {');
    expect(source).toContain('setInvalid(field);');
    expect(source).toContain('ref.current?.focus();');
    expect(source).toContain("ref.current?.scrollIntoView({ block: 'nearest' });");
    expect(source).toContain("showError('bits', t('位宽必须 1–32'), bitsRef);");
    expect(source).toContain("showError('initial', t('输出初值只能是 0/1/x，且不长于 {bits} 位', { bits }), initialRef);");
    expect(source).toContain("c.valueKey === 'arst_value' ? arstValueRef : srstValueRef);");
  });

  it('位宽、初值与复位值输入都带 aria-invalid/aria-describedby 和红框', () => {
    expect(source).toContain('const ERR_ID = \'vv-dffports-error\';');
    expect(source).toContain("aria-invalid={invalid === 'bits' || undefined} aria-describedby={invalid === 'bits' ? ERR_ID : undefined}");
    expect(source).toContain("aria-invalid={invalid === 'initial' || undefined} aria-describedby={invalid === 'initial' ? ERR_ID : undefined}");
    expect(source).toContain('aria-invalid={invalid === field || undefined} aria-describedby={invalid === field ? ERR_ID : undefined}');
    expect(source).toContain("borderColor: invalid === 'bits' ? 'var(--danger, #b91c1c)' : undefined");
    expect(source).toContain("borderColor: invalid === 'initial' ? 'var(--danger, #b91c1c)' : undefined");
    expect(source).toContain("borderColor: invalid === field ? 'var(--danger, #b91c1c)' : undefined");
  });

  it('页脚红字带 id 供描述引用，输入一改即清错', () => {
    expect(source).toContain('id={err ? ERR_ID : undefined} data-dffports-hint=');
    expect(source).toContain('const clearError = (field: InvalidField) => {');
    expect(source).toContain("setBits(Math.trunc(Number(e.target.value) || 0)); clearError('bits');");
    expect(source).toContain("setInitial(e.target.value.trim()); clearError('initial');");
    expect(source).toContain("set(e.target.value.trim()); clearError(field);");
  });
});
