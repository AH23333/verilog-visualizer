import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vx：自定义门保存成功焦点回入口钮', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8');

  it('savingGate 落回 false 且焦点在 body 时才还焦', () => {
    const at = src.indexOf('// R667vx');
    const block = src.slice(at, at + 720);
    expect(block).toContain('wasSavingGateRef');
    expect(block).toContain("if (savingGate) { wasSavingGateRef.current = true; return; }");
    expect(block).toContain('ae !== document.body');
    expect(block).toContain('gateButtonRef.current?.focus()');
  });
});
