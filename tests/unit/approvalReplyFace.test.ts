/**
 * R497 P0-2（wb34 UI 全面深度审查）：审批回执失败脸＋settledIds＋堆叠帽＋浮层栈——接线证人。
 * 钉什么：
 *  ① overlayStack 纯账：层次表（approval 压过全窗既有档——wb35 实况表 dialogs 10000 最高，
 *     审批卡被 3000/4000/10000 三层压住＝P0-2 那颗病）、入栈幂等、LIFO 顶、出栈不在册 no-op；
 *  ② 卡面接线：settle 双口（成功收卡/失败原位转脸——⛔ 点钮即收卡后只剩 console）、钮灭不收卡、
 *     键盘路径（role=dialog＋初始焦点＋Enter 默认钮＋Tab 圈内＋Esc 归路由器——wb34 P1#2）、
 *     z 单账（⛔ 手写 2300+stack）；
 *  ③ settledIds→approvalSettledLedger（F17·15 号档甲：账持久化——重载/逐出后桥侧重投⛔ 鬼卡）：
 *     已结算的案重发⛔ 鬼卡（答完还能再答＝wb34 P1#5）；含帽防无界＋TTL；
 *  ④ 堆叠帽：视口装不下进排队＋排队数明示（第 N+1 张滑出视口⛔——wb34 P1#4）；
 *     relayout 按可见卡数组定位（⛔ stack 计数只增不减＝收卡留缺口）；
 *  ⑤ en 键在册（i18n 完备性闸的抓漏位）。
 * vitest 环境＝node（无 jsdom）⇒ DOM 行为走源码钉（approvalCardCollapse.test.ts 同款手法）；纯账直跑。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// approvalClient 模块级 install*Dock 依赖 window/document——桩掉（approvalCardCollapse.test.ts 同款）
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeAgentApproval: vi.fn(() => Promise.resolve({ resolved: true })),
  bridgeAgentApprovalChoice: vi.fn(() => Promise.resolve({ resolved: true })),
}));

import { pushOverlay, popOverlay, topOverlay, OVERLAY_LAYERS } from '../../src/app/overlayStack';

const read = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('① overlayStack 纯账（z 单账＋Esc 路由的底账）', () => {
  const mk = (id: string): HTMLElement => ({ id, contains: () => false } as unknown as HTMLElement);
  it('层次表：审批层压过全窗既有档（wb35 实况表最高 10000——被盖＝P0-2 那颗病）', () => {
    expect(OVERLAY_LAYERS.approval).toBeGreaterThan(10000);
  });
  it('入栈幂等（同 id 二进＝一颗）＋LIFO 顶＋出栈不在册 no-op', () => {
    pushOverlay({ id: 'a', element: mk('a'), close: () => {} });
    pushOverlay({ id: 'a', element: mk('a'), close: () => {} }); // 幂等：同 id 二进＝一颗
    expect(topOverlay()?.id).toBe('a');
    pushOverlay({ id: 'b', element: mk('b'), close: () => {} });
    expect(topOverlay()?.id).toBe('b');
    popOverlay('nope'); // 不在册＝no-op（⛔ 抛错收尸）
    expect(topOverlay()?.id).toBe('b');
    popOverlay('b');
    expect(topOverlay()?.id).toBe('a');
    popOverlay('a');
    expect(topOverlay()).toBeNull();
  });
  it('Esc 路由器接线钉：capture 段＋escRouteFor 判据（F19〔15 号档甲〕：焦点落在任一在册浮层即归**栈顶**——⛔ 旧形「只归含焦点者」：审批卡挂卡即抢焦点＋上层对话框后开＝deny 被点＋对话框关不上）', () => {
    const s = read('src/app/overlayStack.ts');
    expect(s).toContain("if (ev.key !== 'Escape') return;");
    expect(s).toContain('const hit = escRouteFor(entries, ev.target as Node | null);');
    expect(s).toContain('}, true);');
  });
});

describe('② 卡面接线（P0-2：回执失败原位出真话——⛔ 点钮即收卡后只剩 console）', () => {
  const src = read('src/lib/host/approvalClient.ts');
  it('settle 双口协议：onReply 签名带结算句柄（成功收卡/失败转脸）', () => {
    expect(src).toContain('export interface ApprovalReplySettle');
    expect(src).toContain('onReply: (value: string, settle: ApprovalReplySettle) => void');
  });
  it('钮灭但卡不收：结算前全钮 disabled；收卡只许 settle.ok 与失败脸「知道了」两臂', () => {
    expect(src).toContain('for (const x of btns) x.disabled = true;');
    expect(src.match(/host\.remove\(\);/g)?.length).toBe(2);
  });
  it('失败脸：标题/桥侧 fail-closed 注/错误码/知道了钮', () => {
    expect(src).toContain("t('⚠ 审批回执失败')");
    expect(src).toContain("t('应答没有送达桥侧——桥侧会在超时后自动拒绝（fail-closed）。')");
    expect(src).toContain("t('错误码：{code}', { code })");
    expect(src).toContain("t('知道了')");
  });
  it('键盘路径（wb34 P1#2）：role=dialog＋初始焦点主钮＋Enter 默认钮＋Tab 圈内＋Esc 归路由器', () => {
    expect(src).toContain("host.setAttribute('role', 'dialog')");
    expect(src).toContain('(primaryBtn ?? btns[0])?.focus();');
    expect(src).toContain("ev.key === 'Enter'");
    expect(src).toContain("ev.key === 'Tab'");
    expect(src).toContain('pushOverlay({ id: opts.id, element: host, close: closeFromEsc });');
  });
  it('z 单账：卡面 z 走 OVERLAY_LAYERS.approval（⛔ 手写 2300+stack 被 3000/4000/10000 压住）', () => {
    expect(src).toContain('OVERLAY_LAYERS.approval');
    expect(src).not.toContain('2300 +');
  });
  it('应答两路都带成功结算＋NOT_FOUND 照旧吞（.then 缺席＝成功也卡死）', () => {
    expect(src).toContain('bridgeAgentApprovalChoice(e.approvalId, value).then(() => settle.ok()).catch(swallow)');
    expect(src).toContain("bridgeAgentApproval(e.approvalId, value === 'allow').then(() => settle.ok()).catch(swallow)");
    expect(src).toContain('if (shouldSwallowApprovalReplyError(err)) { settle.ok(); return; }');
  });
});

describe('③ settledIds→approvalSettledLedger（F17·15 号档甲：账持久化——重载/逐出后桥侧重投⛔ 鬼卡）', () => {
  const src = read('src/lib/host/approvalClient.ts');
  it('两 dock 都查账＋结算两臂（ok/fail）都记账', () => {
    expect(src).toContain("import { isSettled, markSettled } from './approvalSettledLedger';");
    expect(src).toContain('if (isSettled(e.approvalId)) return;');
    expect(src).toContain('if (isSettled(cardId)) return;');
    expect(src.match(/markSettled\(opts\.id\);/g)?.length).toBe(2);
  });
  it('持久段在册：localStorage 落账＋帽 400＋TTL 30min（＞桥侧 540s 重投窗）——ledger 本体', () => {
    const ledger = read('src/lib/host/approvalSettledLedger.ts');
    expect(ledger).toContain("const SETTLED_KEY = 'vv-ai-approval-settled';");
    expect(ledger).toContain('export const SETTLED_IDS_CAP = 400;');
    expect(ledger).toContain('export const SETTLED_TTL_MS = 30 * 60 * 1000;');
  });
});

describe('④ 堆叠帽：视口装不下进排队＋排队数明示（wb34 P1#4——第 N+1 张⛔ 滑出视口）', () => {
  const src = read('src/lib/host/approvalClient.ts');
  it('帽＝视口现算；超帽进 waitingQueue；排队徽 data-vv-approval-queue；收卡/转脸后放行', () => {
    expect(src).toContain('function approvalStackCap(): number');
    expect(src).toContain('waitingQueue.push(opts);');
    expect(src).toContain("setAttribute('data-vv-approval-queue', '1')");
    expect(src).toContain('pumpWaitingQueue();');
  });
  it('relayout 按可见卡数组定位（⛔ stack 计数只增不减＝收卡留缺口）', () => {
    expect(src).toContain('function relayoutApprovals(): void');
    expect(src).not.toContain('let stack = 0;');
  });
});

describe('⑤ en 键在册（i18n 完备性闸的抓漏位）', () => {
  it('失败脸/排队徽五键', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'⚠ 审批回执失败':");
    expect(en).toContain("'应答没有送达桥侧——桥侧会在超时后自动拒绝（fail-closed）。':");
    expect(en).toContain("'错误码：{code}':");
    expect(en).toContain("'（无错误详情）':");
    expect(en).toContain("'还有 {n} 张审批排队中':");
  });
});
