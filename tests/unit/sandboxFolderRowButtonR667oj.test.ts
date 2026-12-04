import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oj：沙盒文件夹行主操作改原生按钮，改名输入不再嵌进 role=button', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('文件夹行是纯容器，展开按钮与改名输入互斥同级', () => {
    const i = src.indexOf('data-sbfolder={child.path}');
    expect(i).toBeGreaterThan(-1);
    const end = src.indexOf('role="group" id={childGroupId}', i);
    expect(end).toBeGreaterThan(i);
    const block = src.slice(i, end);
    expect(block).not.toContain('role="button"');
    expect(block).toContain('className="sb-folder-main"');
    expect(block).toContain('aria-expanded={!isCollapsed}');
    expect(block).toContain('aria-controls={isCollapsed ? undefined : childGroupId}');
  });

  it('展开按钮铺满行且有焦点环', () => {
    expect(css).toContain('.sb-folder-main {');
    expect(css).toContain('.sb-folder-main:focus-visible');
  });
});
