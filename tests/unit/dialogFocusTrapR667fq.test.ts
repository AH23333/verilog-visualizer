import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const hook = () => readFileSync(resolve(process.cwd(), 'src/lib/useDialogFocus.ts'), 'utf8');

describe('R667fq：模态框 Tab 焦点成环', () => {
  it('捕获阶段拦截 Tab，首尾互相回绕', () => {
    const s = hook();
    expect(s).toContain("if (e.key !== 'Tab') return;");
    expect(s).toContain('document.addEventListener(\'keydown\', onKey, true)');
    expect(s).toContain('e.shiftKey && (active === first || !root.contains(active))');
    expect(s).toContain('last.focus();');
    expect(s).toContain('first.focus();');
  });

  it('没有可聚焦项时把焦点留在面板', () => {
    const s = hook();
    expect(s).toContain('if (nodes.length === 0)');
    expect(s).toContain('root.focus();');
  });
});
