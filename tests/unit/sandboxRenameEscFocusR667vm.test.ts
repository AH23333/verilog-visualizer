import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

describe('R667vm：行内改名 Esc 真取消且焦点还给行主按钮', () => {
  it('Esc 走 cancelLocalRename 并吃掉收尾 blur', () => {
    const s = src();
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelLocalRename({ kind: 'file', key: f.id }); }");
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelLocalRename({ kind: 'folder', key: child.path }); }");
    expect(s).toContain('if (skipBlurCommitRef.current) { skipBlurCommitRef.current = false; return; }');
  });

  it('取消后按 target 找回行主按钮；文件行带 id 锚', () => {
    const s = src();
    expect(s).toContain('skipBlurCommitRef.current = true;');
    expect(s).toContain('focusRowAfterRename(target);');
    expect(s).toContain("const primary = document.querySelector<HTMLElement>(`[${attr}=\"${CSS.escape(target.key)}\"] ${cls}`);");
    expect(s).toContain('data-sbfile-id={f.id}');
  });
});
