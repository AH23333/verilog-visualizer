import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gf：沙盒文件树行可键盘打开', () => {
  it('文件行主操作是具名原生按钮，Enter/空格走浏览器默认，子钮不冒泡', () => {
    const s = read('src/components/SandboxFileTree.tsx');
    expect(s).toContain('aria-label={selected ? t(\'打开文件「{name}」（已选中）\', { name: f.name }) : t(\'打开文件「{name}」\', { name: f.name })}');
    expect(s).toContain('className="sb-file-main"');
    expect(s).toContain("if (e.key === 'F2')");
    expect(s).not.toContain("if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(f); }");
    expect(read('src/i18n/en.ts')).toContain('\'打开文件「{name}」\'');
  });
});
