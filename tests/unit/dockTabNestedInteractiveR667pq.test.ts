import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pq：dockview tab 内嵌关闭叉移出可访问树', () => {
  it('关闭叉 aria-hidden + tabIndex -1，补丁走一帧合并的 MutationObserver', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    expect(s).toContain("el.removeAttribute('role');");
    expect(s).toContain("el.setAttribute('aria-hidden', 'true');");
    expect(s).toContain("observer.observe(root, { childList: true, subtree: true });");
  });
});
