import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667uq：沙盒多选删除菜单不再把占位符念给用户', () => {
  it('删除菜单项把 ids.length 喂给 {count}', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
    expect(s).toContain("label: t('删除 {count} 个文件', { count: ids.length })");
    expect(s).not.toContain("label: t('删除 {count} 个文件'),");
  });

  it('同组复制/剪切仍各带自己的计数参数', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
    expect(s).toContain("t('已复制 {count} 个文件', { count: ids.length })");
    expect(s).toContain("t('已剪切 {count} 个文件', { count: ids.length })");
  });
});
