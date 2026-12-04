import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ov：仿真拉起臂身份恒定，下游依赖可写实', () => {
  it('startSimClamped 走 ref + 空依赖 useCallback', () => {
    expect(src).toContain('const startSimClampedRef = useRef<(c: { start: () => void } | null | undefined) => void>(() => {});');
    expect(src).toContain('startSimClampedRef.current = (c: { start: () => void } | null | undefined): void => {');
    expect(src).toContain('const startSimClamped = useCallback((c: { start: () => void } | null | undefined): void => startSimClampedRef.current(c), []);');
  });

  it('三处调用都把 startSimClamped 写进依赖', () => {
    expect(src).toContain('}, [showToast, startSimClamped]);');
    expect(src).toContain('}, [settings, startSimClamped]);');
  });
});
