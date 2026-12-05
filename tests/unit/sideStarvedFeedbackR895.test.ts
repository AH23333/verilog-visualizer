import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(resolve(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const shell = (): string => read('src/app/IdeShell.tsx');

const chunk = (s: string, start: string, end: string): string => {
  const a = s.indexOf(start);
  const b = s.indexOf(end, a + start.length);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return s.slice(a, b);
};

describe('R895 窄档 starved 侧栏点击零反馈', () => {
  it('报到只认 sideFit.starved，并把「窗口太窄」按 warn 抛出', () => {
    const fn = chunk(shell(), 'const notifySideStarved = (): boolean => {', 'const openSearchView');
    expect(fn).toContain('if (!sideFit.starved) return false;');
    expect(fn).toContain("showNotice(t('窗口太窄，侧栏放不下；请把窗口拉宽后再打开。'), { severity: 'warn' });");
    expect(fn).toContain('return true;');
  });

  it('开侧栏三个入口都先报到，再改 sideView/sideOpen', () => {
    const s = shell();
    const entries = [
      chunk(s, 'const openSearchView = () => {', '};'),
      chunk(s, 'const toggleSideView = (v: SideViewKind) => {', '};'),
      chunk(s, 'const toggleSearchView = () => {', '};'),
    ];
    expect(s.match(/if \(notifySideStarved\(\)\) return;/g)?.length).toBe(3);
    for (const fn of entries) {
      expect(fn.indexOf('if (notifySideStarved()) return;')).toBeLessThan(fn.indexOf('setSide'));
    }
    expect(s).not.toContain('if (sideFit.starved) return;');
  });

  it('资源管理器钮并入 toggleSideView，五颗视图钮不再各写一套开关', () => {
    const s = shell();
    expect(s).toContain("onClick={() => toggleSideView('explorer')}");
    expect(s).not.toContain("if (sideView !== 'explorer') { setSideView('explorer');");
  });

  it('英文词条已补，非中文界面不会漏原文', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'窗口太窄，侧栏放不下；请把窗口拉宽后再打开。': 'The window is too narrow for the sidebar. Widen the window and try again.',");
  });
});
