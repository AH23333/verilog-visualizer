import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wf：沙盒文件树根补组名', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('根是带 aria-label 的 group，行按钮仍在其中', () => {
    expect(src).toContain('<div data-sandbox-filetree role="group" aria-label={t(\'文件\')}');
    expect(src).toContain('{folderRows(root, 0)}');
    expect(src).toContain('{rootFiles.map((f) => fileRow(f, 0))}');
  });
});
