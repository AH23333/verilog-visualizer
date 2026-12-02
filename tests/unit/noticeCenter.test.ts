/**
 * UI 拉齐批 B7a 闸：通知中心（历史面＋铃铛）——
 *  ① 历史面（新颗入账新→旧／同文案重入不堆第二行／帽 50 挤最旧／clearAllNotices 三件套一把清）；
 *  ② 未读水位（unseenNoticeCount／markNoticesSeen／clear 后归零）＋订阅派发；
 *  ③ formatClock 纯函数；
 *  ④ 接线源码钉（铃铛徽章条件渲染／面板锚／清除钮／壳右簇末颗）。
 * ⚠ noticeService 是模块单例——每用例 clearAllNotices() 清场（⛔ 留脏账给别家）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  showNotice, dismissNotice, getActiveNotices, getNoticeHistory, unseenNoticeCount,
  markNoticesSeen, clearAllNotices, subscribeNoticeHistory,
} from '../../src/app/noticeService';
import { formatClock } from '../../src/app/StatusBar';

beforeEach(() => { clearAllNotices(); });

describe('B7a ①：历史面（visible 队列之外的那本账）', () => {
  it('新颗入账＋新→旧序；visible 自退/被撤不影响历史', () => {
    showNotice('第一句');
    showNotice('第二句', { severity: 'warn' });
    const h = getNoticeHistory();
    expect(h.map((r) => r.text)).toEqual(['第二句', '第一句']);
    expect(h[0].severity).toBe('warn');
    // visible 被撤＝历史照在（「错过什么了」的查账处）；clearAllNotices 才两把一起清
    for (const n of [...getActiveNotices()]) dismissNotice(n.id);
    expect(getActiveNotices()).toEqual([]);
    expect(getNoticeHistory()).toHaveLength(2);
    clearAllNotices();
    expect(getNoticeHistory()).toEqual([]);
  });
  it('同文案重入＝历史不堆第二行（N2 去重同族口径）', () => {
    showNotice('同一句话');
    showNotice('同一句话');
    showNotice('同一句话');
    expect(getNoticeHistory().filter((r) => r.text === '同一句话')).toHaveLength(1);
  });
  it('帽 50：溢出挤最旧（⛔ 无界堆）', () => {
    for (let i = 0; i < 55; i += 1) showNotice(`n${i}`);
    const h = getNoticeHistory();
    expect(h).toHaveLength(50);
    expect(h[0].text).toBe('n54');   // 最新在前
    expect(h[49].text).toBe('n5');    // n0..n4 被挤掉
  });
  it('clearAllNotices＝可见＋历史＋水位一把清（⛔ 留半截）', () => {
    showNotice('a');
    showNotice('b', { sticky: true });
    clearAllNotices();
    expect(getActiveNotices()).toEqual([]);
    expect(getNoticeHistory()).toEqual([]);
    expect(unseenNoticeCount()).toBe(0);
  });
});

describe('B7a ②：未读水位与订阅', () => {
  it('unseen＝seq−seenSeq；markNoticesSeen 清零；订阅在入账/已读/清除三处都派', () => {
    let ticks = 0;
    const off = subscribeNoticeHistory(() => { ticks += 1; });
    showNotice('x');
    showNotice('y');
    expect(unseenNoticeCount()).toBe(2);
    markNoticesSeen();
    expect(unseenNoticeCount()).toBe(0);
    showNotice('z');
    expect(unseenNoticeCount()).toBe(1);
    expect(ticks).toBeGreaterThanOrEqual(4);   // 入账×3＋已读×1（清除再 +1）
    clearAllNotices();
    expect(ticks).toBeGreaterThanOrEqual(5);
    off();
  });
});

describe('B7a ③：formatClock 纯函数', () => {
  it('HH:MM:SS 补零', () => {
    expect(formatClock(new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe('03:04:05');
    expect(formatClock(new Date(2026, 11, 31, 23, 59, 58).getTime())).toBe('23:59:58');
  });
});

describe('B7a ④：接线源码钉', () => {
  it('铃铛锚＋徽章条件渲染（未读>0 才长）＋面板锚＋清除钮＋壳右簇末颗', () => {
    const sb = readFile('src/app/StatusBar.tsx');
    expect(sb).toContain('data-workbench-status-bell');
    expect(sb, '徽章只在未读>0 时长（⛔ 常驻 0 徽章）').toContain("{unseen > 0 && <span className=\"ide-status-bell-badge\" data-workbench-status-bell-badge>{unseen}</span>}");
    expect(sb, '开盖＝全部已读').toContain('if (next) markNoticesSeen();');
    expect(sb).toContain('data-workbench-notice-center');
    expect(sb).toContain('data-workbench-notice-clear');
    expect(sb, 'R667g：空列表⛔ 留死「全部清除」钮').toContain('rows.length > 0 && (');
    expect(sb, '清除＝三件套一把清').toContain('clearAllNotices()');
    expect(sb).toContain('data-workbench-notice-empty');
    expect(sb).toContain('data-workbench-notice-row');
    // 用户反馈①（2026-11-16）：面板曾挂在铃铛 wrap 里被 .ide-statusbar 的 overflow:hidden 整颗裁掉
    // （点击其实开了、只是看不见）——修法＝portal 到 document.body＋fixed 右下角（VS Code 本尊停靠位）。
    expect(sb, '面板走 portal——statusbar overflow:hidden 裁不掉').toContain('createPortal(');
    expect(sb, 'portal 落点是 body').toContain('document.body');
    expect(sb, '点外关（wrap/portal 面板外点击；R667g：清除钮卸树后也要豁免）').toContain("closest?.('[data-workbench-notice-wrap], [data-workbench-notice-center], [data-workbench-notice-clear]')");
    // R531·U13（16 号档 P3）改口：Esc 关带 escBelongsTo 守卫（keyboardGuards 在场台账——
    // 更上层消费者后开＝让路，⛔ 一颗 Esc 连坐关掉人家底下的通知中心）。
    expect(sb, 'Esc 关（带台账守卫）').toContain("if (e.key === 'Escape' && escBelongsTo('ide-status-bell'))");
    expect(sb, '报到/销账两拍（开面板＝claimEsc；卸载＝releaseEsc）').toContain("claimEsc('ide-status-bell')");
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '铃铛挂右簇末颗').toContain('<StatusBell />');
    const css = readFile('src/app/ide.css');
    expect(css, '面板 fixed 停靠（⛔ absolute 锚在状态栏内＝被 overflow:hidden 裁掉）').toMatch(/\.ide-notice-center\s*\{[^}]*position:\s*fixed/s);
    expect(css, 'fixed 层级盖过工作台浮层（<模态 1000）').toMatch(/\.ide-notice-center\s*\{[^}]*z-index:\s*950/s);
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
