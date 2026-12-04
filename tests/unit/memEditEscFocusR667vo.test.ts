import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8');

describe('R667vo：存储器单元 Esc 真取消并还焦', () => {
  it('Esc 走 cancelEdit，收尾 blur 被吃掉', () => {
    const s = src();
    expect(s).toContain('const skipBlurCommitRef = useRef(false);');
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(addr); }");
    expect(s).toContain('if (skipBlurCommitRef.current) { skipBlurCommitRef.current = false; return; }');
  });

  it('取消后按地址找回本行编辑钮；Enter 成功才挂跳过旗', () => {
    const s = src();
    expect(s).toContain('document.querySelector<HTMLElement>(`[data-mem-edit="${addr}"]`)?.focus()');
    expect(s).toContain('if (commit(addr, draft)) { skipBlurCommitRef.current = true; focusEdit(addr); }');
  });
});
