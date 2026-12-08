import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ne：工作台错误横幅可被读屏即时播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

  it('保存 / 红线 / 盘上丢失 / 文档打开失败四条错误都是 alert', () => {
    for (const id of [
      'data-workbench-source-save-error',
      'data-workbench-source-config-error',
      'data-workbench-source-disk-gone',
      'data-workbench-panel-doc-error',
    ]) {
      const i = src.indexOf(id);
      expect(i).toBeGreaterThan(-1);
      expect(src.slice(Math.max(0, i - 300), i)).toContain('<IdeError');
    }
  });
});
