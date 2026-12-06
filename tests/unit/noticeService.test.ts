/**
 * R424／批次①：通知服务层纯逻辑单测（无 DOM——状态机可脱离渲染真跑；
 * 渲染面 notice.ts 的堆叠/点击关归真机那格，与 QuickInputLayer 同一纪律）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  showNotice, dismissNotice, getActiveNotices, subscribeNotices,
  recordNoticeHistory, getNoticeHistory, unseenNoticeCount, markNoticesSeen,
} from '../../src/app/noticeService';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');

afterEach(() => {
  // 模块级单例——逐颗撤净再进下一颗用例（⛔ 跨用例残留计时器）。
  for (const n of getActiveNotices()) dismissNotice(n.id);
  vi.useRealTimers();
});

describe('noticeService 队列（多颗不互吞）', () => {
  it('showNotice：入队即快照可见，默认 severity=info', () => {
    const h = showNotice('第一句');
    const items = getActiveNotices();
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe('第一句');
    expect(items[0].severity).toBe('info');
    expect(items[0].id).toBe(h.id);
  });

  it('不同文案互不吞（R422 单槽顶掉的正是这条）', () => {
    showNotice('没能保存——已停止关闭（编辑器里那份还在）。');
    showNotice('当前没有打开的画布格——命令没人接。');
    expect(getActiveNotices().map((n) => n.text)).toEqual([
      '没能保存——已停止关闭（编辑器里那份还在）。',
      '当前没有打开的画布格——命令没人接。',
    ]);
  });

  it('同文案重入＝重计时不堆第二颗（watch 抖动去重）', () => {
    vi.useFakeTimers();
    showNotice('盘上这份文件读不出来了');
    vi.advanceTimersByTime(4000);
    showNotice('盘上这份文件读不出来了');   // 重入：还是那颗，计时重开
    expect(getActiveNotices()).toHaveLength(1);
    vi.advanceTimersByTime(4000);           // 距第二枪 4s——⛔ 被第一枪的旧计时误退
    expect(getActiveNotices()).toHaveLength(1);
    vi.advanceTimersByTime(2000);           // 距第二枪 6s → 自退
    expect(getActiveNotices()).toHaveLength(0);
  });

  it('超帽挤最旧（有界堆叠——⛔ 无界刷屏）', () => {
    const first = showNotice('第 1 句');
    for (let i = 2; i <= 6; i++) showNotice(`第 ${i} 句`);
    const items = getActiveNotices();
    expect(items).toHaveLength(5);
    expect(items[0].text).toBe('第 2 句');   // 最旧被挤
    expect(items.map((n) => n.text)).not.toContain('第 1 句');
    void first;
  });
});

describe('noticeService 退场（自动退/dismiss/closed）', () => {
  it('缺省 6000ms 自退（R422 行为原样）', () => {
    vi.useFakeTimers();
    showNotice('会自己走');
    vi.advanceTimersByTime(5999);
    expect(getActiveNotices()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(getActiveNotices()).toHaveLength(0);
  });

  it('timeoutMs 自定义', () => {
    vi.useFakeTimers();
    showNotice('短句', { timeoutMs: 1000 });
    vi.advanceTimersByTime(1000);
    expect(getActiveNotices()).toHaveLength(0);
  });

  it('dismiss 即撤；重复 dismiss＝no-op（⛔ 误伤后来同位者）', () => {
    const h = showNotice('手动关');
    h.dismiss();
    expect(getActiveNotices()).toHaveLength(0);
    const other = showNotice('另一颗');
    h.dismiss();                              // 旧句柄再按＝no-op
    expect(getActiveNotices().map((n) => n.text)).toEqual(['另一颗']);
    other.dismiss();
  });

  it('closed：dismiss／自动退／被挤 三条路都 resolve', async () => {
    vi.useFakeTimers();
    const a = showNotice('被手动撤');
    a.dismiss();
    await expect(a.closed).resolves.toBeUndefined();

    const b = showNotice('等自退');
    vi.advanceTimersByTime(6000);
    await expect(b.closed).resolves.toBeUndefined();

    const c = showNotice('会被挤');
    for (let i = 0; i < 5; i++) showNotice(`垫句 ${i}`);
    await expect(c.closed).resolves.toBeUndefined();
  });
});

describe('noticeService 订阅与 severity', () => {
  it('subscribe：入队/退场各通知一次；退订后不收', () => {
    let calls = 0;
    const off = subscribeNotices(() => { calls++; });
    const h = showNotice('x');
    expect(calls).toBe(1);
    h.dismiss();
    expect(calls).toBe(2);
    off();
    const h2 = showNotice('y');
    expect(calls).toBe(2);
    h2.dismiss();
  });

  it('severity 进快照；审查 N2：去重键＝text+severity——同文案不同档＝两颗并存（⛔ 就地降级/升级）', () => {
    showNotice('读不出来了', { severity: 'error' });
    expect(getActiveNotices()[0].severity).toBe('error');
    showNotice('读不出来了');   // 同文案 info＝另一颗（N2 前旧码会把 error 就地降级成 info）
    const hits = getActiveNotices().filter((n) => n.text === '读不出来了');
    expect(hits).toHaveLength(2);
    expect(hits.some((n) => n.severity === 'error') && hits.some((n) => n.severity === 'info')).toBe(true);
  });
});

describe('批次⑤ noticeService：action + sticky（SandboxCanvas toast 收编的两块新选项）', () => {
  it('①向后兼容：不带新字段的旧调用＝缺省行为逐字不变（6000ms 自退、无钮）', () => {
    vi.useFakeTimers();
    showNotice('旧调用点原样');
    expect(getActiveNotices()[0].action).toBeUndefined();
    vi.advanceTimersByTime(5999);
    expect(getActiveNotices()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(getActiveNotices()).toHaveLength(0);
  });
  it('②sticky＝不自退（100 秒后还在场）；dismiss 照撤', () => {
    vi.useFakeTimers();
    const h = showNotice('SVG 已导出：C:/tmp/a.svg', { sticky: true });
    vi.advanceTimersByTime(100_000);
    expect(getActiveNotices()).toHaveLength(1);
    h.dismiss();
    expect(getActiveNotices()).toHaveLength(0);
  });
  it('③action 进快照（label 可读、run 在场时真调）', () => {
    const calls: string[] = [];
    showNotice('导出成功', { action: { label: '打开所在目录', run: () => calls.push('reveal') } });
    const it0 = getActiveNotices()[0];
    expect(it0.action?.label).toBe('打开所在目录');
    it0.action?.run();
    expect(calls).toEqual(['reveal']);
  });
  it('④⛔ 悬挂回调：三条退场路（dismiss/自退/被挤）后旧快照 run＝no-op', () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const a = showNotice('甲', { action: { label: 'x', run: () => calls.push('甲') } });
    const snapA = getActiveNotices().find((n) => n.text === '甲')!;
    snapA.action?.run();
    expect(calls).toEqual(['甲']);
    a.dismiss();
    snapA.action?.run();                       // 手动关后＝no-op
    const b = showNotice('乙', { timeoutMs: 100, action: { label: 'y', run: () => calls.push('乙') } });
    const snapB = getActiveNotices().find((n) => n.text === '乙')!;
    vi.advanceTimersByTime(100);
    snapB.action?.run();                       // 自退后＝no-op
    void b;
    const c = showNotice('丙', { action: { label: 'z', run: () => calls.push('丙') } });
    const snapC = getActiveNotices().find((n) => n.text === '丙')!;
    for (let i = 0; i < 8; i++) showNotice(`挤${i}`);   // 丙被帽挤（有界堆叠）
    snapC.action?.run();                       // 被挤后＝no-op
    void c;
    expect(calls).toEqual(['甲']);             // 只有在场那一次真响了
  });
  it('⑤审查 N2：重入只在显式提供时覆盖——不带 action/sticky 的路过重入⛔ 抹原颗', () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    showNotice('导出', { sticky: true, action: { label: '开目录', run: () => calls.push('x') } });
    expect(getActiveNotices()[0].action?.label).toBe('开目录');
    showNotice('导出');                        // 重入不带钮不带 sticky＝原样承继（N2 前旧码抹钮＋撤 sticky）
    expect(getActiveNotices()).toHaveLength(1);
    expect(getActiveNotices()[0].action?.label).toBe('开目录');
    vi.advanceTimersByTime(100_000);
    expect(getActiveNotices()).toHaveLength(1); // sticky 没被降级成 6s 自退
    // 显式提供才覆盖：带新钮的重入真换（摘钮能力随 N2 收窄——要摘就 dismiss 重开，⛔ 路过重入偷摘）。
    showNotice('导出', { action: { label: '换新', run: () => calls.push('y') } });
    expect(getActiveNotices()).toHaveLength(1);
    expect(getActiveNotices()[0].action?.label).toBe('换新');
    expect(calls).toEqual([]);
  });
});

/** B83：就地错误族同步历史面——ExplorerOps／UnifiedTree 的就地 flash（6s 会退）进铃铛历史，
 *  ⛔ 弹 toast（就地行已呈＝双呈吵）；「错过 6s＝那句失败永远查不到」的漏看缺口在这收口。 */
describe('B83：recordNoticeHistory（就地错误族的历史面公开臂）', () => {
  it('入历史＋徽章亮，⛔ 弹 toast（可见队列空——就地行已呈，双呈吵）', () => {
    markNoticesSeen();
    recordNoticeHistory('有 2 颗没能移动：a.v（撞名）', 'error');
    expect(getActiveNotices(), '可见队列不被污染').toHaveLength(0);
    expect(unseenNoticeCount(), '徽章照常亮').toBe(1);
    const hist = getNoticeHistory();
    expect(hist[0]?.text).toBe('有 2 颗没能移动：a.v（撞名）');
    expect(hist[0]?.severity).toBe('error');
  });
  it('R1040：历史面也不留 [CODE]（就地错误族递原始串＝入账口翻人话）', () => {
    recordNoticeHistory('[ENTRY_UNREADABLE] 入口文件读不到：adder.v（可能刚被改名或删掉；重新选一次源）', 'error');
    const text = getNoticeHistory()[0]?.text ?? '';
    expect(text).not.toContain('[ENTRY');
    expect(text).toContain('adder.v');
    expect(text).toContain('资源管理器');
  });
  it('接线：ExplorerOps 包 flash 一处＝全族入座（⛔ 每调用点加行）', () => {
    const eo = read('src/app/ExplorerOps.tsx');
    expect(eo, 'import 在案').toContain("import { recordNoticeHistory } from './noticeService';");
    expect(eo, '包一处（先记历史再上就地行）').toContain("const flash = (s: string) => { recordNoticeHistory(s, 'error'); flashRaw(s); };");
    expect(eo, '原始臂改名 flashRaw（⛔ 绕过直调旧臂）').toContain('flashNote: flashRaw');
  });
  it('接线：UnifiedTree 同款包一处＋import 在案', () => {
    const ut = read('src/app/UnifiedTree.tsx');
    expect(ut, 'import 在案').toContain("import { recordNoticeHistory } from './noticeService';");
    expect(ut, 'flash 先记历史').toContain("recordNoticeHistory(s, 'error');");
  });
});
