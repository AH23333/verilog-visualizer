import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R835：快捷键表命令格升为行表头', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('命令格是 th scope=row，且用 aria-label 只报命令名，不把复制钮文案算进行名', () => {
    const s = read('src/app/KeybindingsView.tsx');
    expect(s).toContain('<th scope="row" className="ide-kb-col-title" title={r.id} aria-label={r.title}>');
    expect(s).toContain('</th>\n                <td className="ide-kb-col-keys">');
  });

  it('表头粘顶只作用于 thead；行表头保持普通行距与常规字重', () => {
    const css = read('src/app/ide.css');
    expect(css).toContain('.ide-kb-table thead th {');
    expect(css).toContain('.ide-kb-table td, .ide-kb-table tbody th {');
    expect(css).toContain('.ide-kb-table tbody th { text-align: left; font-weight: 400; }');
  });
});
