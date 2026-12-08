import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ng：资源管理器操作回执可被读屏播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/ExplorerOps.tsx'), 'utf8');

  it('中性回执是 status、拒单是 alert', () => {
    const note = src.indexOf('data-workbench-op-note');
    const err = src.indexOf('data-workbench-op-error');
    expect(src.slice(note - 80, note)).toContain('role="status"');
    // 错误脸统一走 IdeError（role=alert 在 IdeError.tsx 一颗主人）
    expect(src.slice(err - 120, err)).toContain('<IdeError');
  });
});
