import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R748：搜索截断提示进入 live region', () => {
  it('四种截断提示都带 role=status，避免只播命中数不播「只查了一部分」', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect((s.match(/data-workbench-search-truncated role="status"/g) ?? []).length).toBe(4);
  });
});
