/**
 * UI 拉齐批 B2a 闸：状态栏问题计数读数（点击＝开底面板问题 tab）——
 *  ① 同源计数（B67 起＝problemsView 的 countProblemsFrom——与面板同一颗折法〔本地 countSeverities 退役〕）；
 *  ② 接线源码钉（StatusProblems 锚进 IdeShell 左簇／两源真读／降级「—」／BottomPanel 受控 tab）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { countProblemsFrom } from '../../src/app/problemsView';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('UI 拉齐批 B2a：状态栏问题计数（点击开问题面板）', () => {
  // ── ① 同源计数（B67：countProblemsFrom——与面板同一颗折法） ──
  it('分账：配置行按 error 布尔、留档行按 severity，两源合计', () => {
    const cfg = [
      { path: 'a.json', line: 1, message: 'x', error: true },
      { path: 'a.json', line: 2, message: 'y', error: false },
    ];
    const cp = [
      { fileName: 'top.v', line: 3, message: 'm1', severity: 'error' as const },
      { fileName: 'top.v', line: null, message: 'm2', severity: 'warning' as const },
      { fileName: 'lib.v', line: 9, message: 'm3', severity: 'warning' as const },
    ];
    expect(countProblemsFrom(cfg, cp)).toEqual({ errors: 2, warnings: 3 });
  });
  it('空两源＝双零（不是缺席——VS Code 栏上恒在）', () => {
    expect(countProblemsFrom([], [])).toEqual({ errors: 0, warnings: 0 });
  });
  it('B67：StatusBar 走同源入口（本地 countSeverities 已退役——两处各算必打架）', () => {
    const sb = read('src/app/StatusBar.tsx');
    expect(sb).toContain('countProblemsFrom(snapshotConfigProblems(), narrowProblems(snap?.problems ?? []), bindingWatch.panelRows())');
    expect(sb.includes('export function countSeverities'), '本地 countSeverities 回潮').toBe(false);
  });

  // ── ② 接线源码钉 ──
  const sb = read('src/app/StatusBar.tsx');
  const sbCode = stripComments(sb);
  const shell = read('src/app/IdeShell.tsx');
  const bp = stripComments(read('src/app/BottomPanel.tsx'));

  it('StatusProblems：两源＝配置活账＋编译留档（与 BottomPanel 徽章同一真源，⛔ 第三套）', () => {
    expect(sbCode, '配置活账真读（snapshot＋订阅）').toContain('snapshotConfigProblems()');
    expect(sbCode, '活账订阅刷新拍').toContain('subscribeConfigProblems(bump)');
    expect(sbCode, '编译留档真读').toContain('bridgeCompileLogSnapshot()');
    expect(sbCode, '编译收口事件腿（vv-compile-done——BottomPanel ③号触发同款）').toContain("const onDone = (): void => refresh(true);");
    expect(sbCode, '编译收口挂监听').toContain("window.addEventListener('vv-compile-done', onDone)");
    expect(sbCode, '卸载摘监听').toContain("window.removeEventListener('vv-compile-done', onDone)");
    expect(sbCode, '留档窄化复用 BottomPanel 同一颗（⛔ 第二份判据）').toContain('narrowProblems(snap?.problems ?? [])');
  });
  it('降级诚实：留档读不出＝「—」＋title 说破（⛔ 半源合计冒充全量／⛔ 拿旧档装新读）', () => {
    expect(sbCode, '读不出＝snap 清空').toContain('setSnap(null); setReadErr(errorText(e));');
    expect(sbCode.match(/readErr \? '—' : counts\./g)?.length, '错误/警告两格都降级「—」').toBe(2);
    expect(sbCode, 'title 说破哪条腿').toContain("t('编译留档读不出：{e}', { e: readErr })");
    expect(sbCode, '降级期正常 title ⛔ 冒名').toContain("t('问题（点击打开问题面板）')");
  });
  it('壳接线：左簇在场＋点击开面板切问题 tab（同一颗主人）', () => {
    expect(shell, '状态栏左簇挂问题计数').toContain('<StatusProblems onOpen={openProblemsPanel} />');
    expect(shell, '开面板切问题 tab 一颗主人（R667j 起同带焦点请求）').toContain('const openProblemsPanel = () => { setPanelOpen(true); setPanelTab(\'problems\'); setPanelFocusRequest((n) => n + 1); };');
    expect(shell, 'panelTab 受控态在壳').toContain("useState<BottomPanelTab>('problems')");   // P5-7：第三 tab 后型上提
    expect(shell, 'BottomPanel 受控 props（B8b 起多行挂钮）').toContain('<BottomPanel tab={panelTab} onTabChange={setPanelTab}');
  });
  it('BottomPanel 受控化：内部不再养 tab state（⛔ 两颗真源）', () => {
    expect(bp.includes("useState<'problems' | 'output'>"), 'BottomPanel 内部 tab state 回潮').toBe(false);
    expect(bp, 'tab 按钮走 onTabChange').toContain("onClick={() => onTabChange('problems')}");
    expect(bp, '键盘 ←→ 也走 onTabChange').toContain('onTabChange(next);');
    // a11y 三件套原样（只提态不改 DOM）
    expect(bp).toContain('role="tablist"');
    expect(bp).toContain("aria-selected={tab === 'problems'}");
  });
  it('R500：开盖副作用出 setState updater（wb34§4——StrictMode 双调不双记 markNoticesSeen）', () => {
    expect(sbCode, 'markNoticesSeen 在 onClick 直调（⛔ 塞进 updater）')
      .toContain('const next = !open; if (next) markNoticesSeen(); setOpen(next);');
    expect(sbCode.includes('markNoticesSeen(); return next'), '副作用还在 updater 里').toBe(false);
  });
});
