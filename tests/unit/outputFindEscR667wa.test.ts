import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wa：输出查找 Esc 先清词再退回输出页签', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

  it('Esc 断冒泡；有词清词，无词把焦点还给输出 tab', () => {
    const at = src.indexOf('data-workbench-output-filter-input');
    const block = src.slice(at, at + 1700);
    expect(block).toContain("else if (e.key === 'Escape') {");
    expect(block).toContain('e.stopPropagation();');
    expect(block).toContain("if (outQuery) { setOutQuery(''); setOutActive(0); }");
    expect(block).toContain('else tabRefs.current.output?.focus();');
  });
});
