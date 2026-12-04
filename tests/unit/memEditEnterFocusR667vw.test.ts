import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vw：存储器单元 Enter 提交后焦点还回编辑钮', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8');

  it('成功提交后走同一颗 focusEdit，失焦提交不抢', () => {
    expect(src).toContain('const focusEdit = (addr: number): void => {');
    expect(src).toContain('if (commit(addr, draft)) { skipBlurCommitRef.current = true; focusEdit(addr); }');
    const blur = src.slice(src.indexOf('onBlur={() => { if (skipBlurCommitRef.current)'), src.indexOf('onKeyDown={(e) => {'));
    expect(blur).not.toContain('focusEdit');
  });
});
