import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8');

describe('R667vl：自定义门保存框取消后焦点还给入口钮', () => {
  it('入口钮有 ref，Esc 与 × 共走 cancelSaveGate', () => {
    const s = src();
    expect(s).toContain('const gateButtonRef = useRef<HTMLButtonElement>(null);');
    expect(s).toContain('ref={gateButtonRef}');
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelSaveGate(); }");
    expect(s).toContain('onClick={cancelSaveGate} aria-label={t(\'取消保存自定义门\')}');
  });

  it('收起后等下一帧还焦，无 rAF 宿主退回微任务', () => {
    const s = src();
    const at = s.indexOf('const cancelSaveGate = (): void => {');
    const block = s.slice(at, at + 430);
    expect(at).toBeGreaterThan(0);
    expect(block).toContain('gateButtonRef.current?.focus()');
    expect(block).toContain("typeof requestAnimationFrame === 'function'");
    expect(block).toContain('queueMicrotask');
  });
});
