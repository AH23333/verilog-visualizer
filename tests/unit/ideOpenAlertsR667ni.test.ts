import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ni：文件打开与侧栏清单错误可被读屏播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

  it('源文件打开失败与侧栏清单读取失败都是 alert', () => {
    for (const id of ['data-workbench-source-error', 'data-workbench-list-error']) {
      const i = src.indexOf(id);
      expect(i).toBeGreaterThan(-1);
      expect(src.slice(i - 100, i)).toContain('role="alert"');
    }
  });
});
