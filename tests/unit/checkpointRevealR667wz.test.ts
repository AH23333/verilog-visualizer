import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { revealDelta } from '../../src/app/checkpointFit';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/CheckpointInbox.tsx'), 'utf8');

describe('R667wz 检查点册子挂矮坞底部时的让位', () => {
  it('真窗读数：host 71–438、册 274.8–454.3 ⇒ 滚 24.3（内含 8px 下内距）', () => {
    expect(revealDelta(71, 438, 274.8, 454.3)).toBeCloseTo(24.3, 5);
  });

  it('册子完整可见＝不动；NaN 也不动', () => {
    expect(revealDelta(71, 438, 280, 430)).toBe(0);
    expect(revealDelta(Number.NaN, 438, 280, 430)).toBe(0);
  });

  it('册顶在宿主顶上方＝向上让；册子高过宿主时最多滚到册顶留 8px', () => {
    expect(revealDelta(71, 438, 40, 200)).toBe(-39);
    expect(revealDelta(71, 438, 100, 600)).toBe(21);
    expect(revealDelta(71, 438, 72, 600)).toBe(0);
  });

  it('接线：显式滚宿主，不再靠 smooth 的 scrollIntoView 猜', () => {
    expect(src).toContain('revealDelta(hr.top, hr.bottom, rr.top, rr.bottom)');
    expect(src).toContain('host.scrollTop += delta');
    expect(src).not.toContain("behavior: 'smooth'");
  });
});
