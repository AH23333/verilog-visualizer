import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oi：沙盒文件行主操作改原生按钮，改名铅笔与输入框不再嵌进 role=button', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('文件行是纯容器，主按钮包内容，铅笔同级', () => {
    const i = src.indexOf('data-sbfile={f.name}');
    expect(i).toBeGreaterThan(-1);
    const end = src.indexOf('const folderRows', i);
    expect(end).toBeGreaterThan(i);
    const block = src.slice(i, end);
    expect(block).not.toContain('role="button"');
    expect(block).toContain('className="sb-file-main"');
    expect(block.indexOf('</button>')).toBeLessThan(block.indexOf('className="sb-rename-btn"'));
    expect(block).toContain('（已选中）');
    expect(block).not.toContain('aria-pressed={selected}');
    expect(readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8')).toContain('\'打开文件「{name}」（已选中）\'');
  });

  it('主按钮铺满行且有焦点环', () => {
    expect(css).toContain('.sb-file-main {');
    expect(css).toContain('.sb-file-main:focus-visible');
  });
});
