import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nl：首页三条操作回执可被读屏播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');

  it('开窗决策 / 初始化 / 示例加载三条中性回执都是 status', () => {
    for (const id of ['data-home-open-note', 'data-home-init-note', 'data-home-examples-note']) {
      const i = src.indexOf(id);
      expect(i).toBeGreaterThan(-1);
      expect(src.slice(i - 100, i)).toContain('role="status"');
    }
  });
});
