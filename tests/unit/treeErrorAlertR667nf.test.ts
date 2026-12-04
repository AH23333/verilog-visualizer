import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nf：统一树错误可被读屏播报', () => {
  it('资源管理器错误条是 alert', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8');
    const i = src.indexOf('data-workbench-u-error');
    expect(src.slice(i - 80, i)).toContain('role="alert"');
  });
});
