import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gx：存储器非法输入不再静默吞掉', () => {
  it('越界/格式错都报错并留在编辑态，错误行是 alert', () => {
    const s = read('src/components/MemoryViewModal.tsx');
    expect(s).toContain('const [err, setErr] = useState(\'\')');
    expect(s).toContain('role="alert"');
    expect(s).toContain('setErr(t(\'请输入 0–{max} 的十进制、{bits} 位二进制或 x\'');
    expect(s, '旧静默退出还在').not.toContain('setEditing(null); setDraft(\'\'); return;');
    expect(read('src/i18n/en.ts')).toContain('\'请输入 0–{max} 的十进制、{bits} 位二进制或 x\'');
  });
});
