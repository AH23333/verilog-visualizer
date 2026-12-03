import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667le：沙盒文件夹 ArrowLeft/Right 收放', () => {
  it('右开左收，折叠/展开各走同一条 toggleFolder', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');
    expect(s).toContain("if (e.key === 'ArrowRight' && isCollapsed) { e.preventDefault(); toggleFolder(child.path); return; }");
    expect(s).toContain("if (e.key === 'ArrowLeft' && !isCollapsed) { e.preventDefault(); toggleFolder(child.path); return; }");
  });
});
