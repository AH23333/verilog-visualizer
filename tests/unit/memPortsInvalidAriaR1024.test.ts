import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1024：存储器端口出错格挂 aria-invalid / aria-describedby', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('出错选择器记进 invalid，错误正文有固定 id', () => {
    expect(source).toContain("const ERR_ID = 'vv-memports-error';");
    expect(source).toContain('const [invalid, setInvalid] = useState(\'\');');
    expect(source).toContain('setInvalid(selector);');
    expect(source).toContain('id={ERR_ID} data-memports-hint');
  });

  it('复位值/初值输入按选择器挂 aria 与 danger 边框', () => {
    expect(source).toContain('aria-invalid={bad || undefined} aria-describedby={bad ? ERR_ID : undefined}');
    expect(source).toContain('borderColor: \'var(--danger, #b91c1c)\'');
    expect(source).toContain("data-memports-bin={field}");
  });

  it('四个元数据输入同样挂 aria，并在编辑时清错', () => {
    for (const f of ['bits', 'abits', 'words', 'offset']) {
      expect(source).toContain(`invalid === '[data-memports-f="${f}"]'`);
    }
    expect(source).toContain('const clearError = () => { setErr(\'\'); setInvalid(\'\'); };');
    expect(source).toContain('clearError(); setBits(');
    expect(source).toContain('clearError(); setOffsetStr(');
  });
});
