import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ld：沙盒文件树 F2 起改名', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('文件行与文件夹行都收 F2，进入同一套行内改名', () => {
    const s = src();
    expect(s).toContain("if (e.key === 'F2') { e.preventDefault(); setLocalRename({ key: f.id, value: baseName(f.name) }); return; }");
    expect(s).toContain("if (e.key === 'F2') { e.preventDefault(); if (!isRenaming) setLocalRename({ key: child.path, value: child.name }); return; }");
  });
});
