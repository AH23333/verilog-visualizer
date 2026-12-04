import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R696：输出查找上/下一处零命中不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

  it('两颗导航钮用 aria-disabled，不挂原生 disabled', () => {
    expect((source.match(/aria-disabled=\{outFound\.hits\.length === 0 \|\| undefined\}/g) ?? []).length).toBe(2);
    expect(source).not.toContain('disabled={outFound.hits.length === 0}');
  });

  it('零命中时点击短路，焦点留在导航钮', () => {
    expect(source).toContain('if (outFound.hits.length > 0) stepOut(-1);');
    expect(source).toContain('if (outFound.hits.length > 0) stepOut(1);');
  });
});
