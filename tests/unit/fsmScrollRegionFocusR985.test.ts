import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R985：状态机空表滚动区可聚焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('滚动区有 region 名，空表时进入 Tab 序', () => {
    expect(source).toContain('role="region" aria-label={t(\'转移列表\')}');
    expect(source).toContain('tabIndex={rows.length ? undefined : 0}');
  });

  it('滚动容器仍可纵向滚动', () => {
    expect(source).toContain("flex: 1, minHeight: 0, overflowY: 'auto'");
  });
});
