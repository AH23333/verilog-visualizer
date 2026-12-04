import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gg：沙盒文件夹行可键盘展开/收起', () => {
  it('文件夹行具名、可 Tab、aria-expanded、Enter/空格切换', () => {
    const s = read('src/components/SandboxFileTree.tsx');
    expect(s).toContain('aria-expanded={!isCollapsed}');
    expect(s).toContain('展开文件夹「{name}」');
    expect(s).toContain('收起文件夹「{name}」');
    expect(s).toContain('className="sb-folder-main"');
    expect(s).toContain('onClick={() => toggleFolder(child.path)}');
    const en = read('src/i18n/en.ts');
    expect(en).toContain('\'展开文件夹「{name}」\'');
    expect(en).toContain('\'收起文件夹「{name}」\'');
  });
});
