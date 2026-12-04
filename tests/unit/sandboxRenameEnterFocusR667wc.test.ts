import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wc：行内改名 Enter 提交后焦点回行主按钮', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('文件夹按新路径找回，失败落回旧路径；文件按 id 找回', () => {
    expect(src).toContain('const commitLocalRename = (target: RenameTarget, value: string): void => {');
    expect(src).toContain('focusRowAfterRename({ ...target, key: newKey }, target.key);');
    expect(src).toContain('target.key.slice(0, target.key.lastIndexOf(\'/\') + 1)');
    expect(src).toContain('(primary ?? fallback)?.focus();');
  });
});
