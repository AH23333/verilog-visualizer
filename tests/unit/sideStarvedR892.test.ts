import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fitSideColumn } from '../../src/app/sideColumnFit';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');
const fit = (iw: number) => fitSideColumn({ iw, userSide: 300, aiW: 0, abW: 48, sideMin: 170, hostMin: 239 });

describe('R892 窄档 starved 侧栏仍漏 1px 边与 16px 搜索内容', () => {
  it('320/360 档连 170px 下界都放不下＝width 0；480 档封顶 193 仍可见', () => {
    expect(fit(320)).toMatchObject({ width: 0, capped: true, starved: true, ceiling: 33 });
    expect(fit(360)).toMatchObject({ width: 0, capped: true, starved: true, ceiling: 73 });
    expect(fit(480)).toMatchObject({ width: 193, capped: true, starved: false, ceiling: 193 });
  });

  it('渲染闸改用 sideVisible，屏上不存在才不挂 aside', () => {
    const s = source();
    expect(s).toContain('const sideVisible = sideOpen && !zen && sideFit.width > 0;');
    expect(s).toContain('{sideVisible && (');
    expect(s).not.toContain('{sideOpen && !zen && (');
  });

  it('五颗活动栏钮的 expanded/controls 全跟 sideVisible（不再指 width 0 的 aside）', () => {
    const s = source();
    expect(s.match(/aria-expanded=\{sideVisible && sideView === '/g)?.length).toBe(5);
    expect(s.match(/aria-controls=\{sideVisible && sideView === '/g)?.length).toBe(5);
    expect(s).not.toContain('aria-expanded={sideOpen && sideView ===');
    expect(s).not.toContain('aria-controls={sideOpen && sideView ===');
  });
});
