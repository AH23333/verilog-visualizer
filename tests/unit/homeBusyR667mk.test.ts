import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mk：首页忙碌态', () => {
  it('开工程/新建/初始化/示例任一在跑时首页报 aria-busy', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
    expect(s).toContain("aria-busy={busy || initBusy || exampleBusy !== null}");
  });
});
