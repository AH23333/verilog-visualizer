/**
 * R991：部件搜索结果行悬停/聚焦时底色换 `--surface-hover #22222b`，
 * 类型与 net 两段说明仍是 `--text-muted #828294`＝4.18:1，低于 AA 4.5。
 * 修：两段说明改 `--text-secondary`（5.29:1），普通态压 `#1f1f1f` 也从 4.59 提到 5.29。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R991 部件搜索结果说明的悬停对比度', () => {
  it('类型与 net 都走次级色', () => {
    expect(src).toContain("marginLeft: 8, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)'");
    expect(src).toContain("marginLeft: 6, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)'");
  });

  it('悬停/聚焦仍只换底色，不改布局', () => {
    expect(src).toContain("onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface-hover)'; }}");
    expect(src).toContain("onFocus={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface-hover)'; }}");
  });
});
