/**
 * F19/F20（15 号档甲·检查点 UI 批）：
 *  ① escRouteFor（F19）行为级：焦点落在**任一**在册浮层＝Esc 归**栈顶**（最新一层）——
 *     ⛔ 焦点所在那颗（旧形「从顶往下找含焦点者」：审批卡挂卡即抢焦点＋更上层对话框开着
 *     ＝Esc 把卡 deny 掉＋stopPropagation 拦死对话框＝「deny 被点＋对话框关不上」）；
 *     焦点全不在册（palette/quickInput/编辑器）＝null 不抢（审批卡非模态——原语义保留）；
 *     空栈／target null＝null。
 *  ② 接线源码钉（F19）：capture 路由器真消费 escRouteFor；检查点回溯已改为会话内非模态面板，
 *     ⛔ 再进浮层栈或监听 Esc。
 *  ③ 源码钉（F20）：15s timer 只喊一声——块内 ⛔ 撤 pending/busyId（落定以事件为准：
 *     旧形假警报定负＋迟到 rewound 被丢＝线程不截枝、屏幕与 server 分叉、后续回滚
 *     userOrdinal 对账错位）；rewound 按 cpId 对账（他枪/迟到他枪 ⛔ 冒领）。
 *  ④ i18n：新句 en 在册（旧句退役零残留——孤儿键闸另有主）。
 * vitest 环境＝node（无 jsdom）⇒ DOM 行为走纯函数＋源码钉（approvalCardCollapse 同款手法）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { escRouteFor, type OverlayEntry } from '../../src/app/overlayStack';

const fakeEntry = (id: string, focusInside: boolean): OverlayEntry => ({
  id,
  // node 环境无 HTMLElement——contains 只答「焦点在不在这一层」（escRouteFor 只用这一颗方法）
  element: { contains: () => focusInside } as unknown as HTMLElement,
  close: () => { /* 路由判据测试不跑 close */ },
});

const read = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('F19：escRouteFor——Esc 归栈顶（最新一层），⛔ 焦点所在那颗', () => {
  it('F19 本案：审批卡在下（挂卡即抢焦点）＋对话框在上＝Esc 归对话框（deny ⛔ 被点）', () => {
    const card = fakeEntry('approval-1', true);          // 焦点在卡（挂卡即 focus 主钮）
    const dialog = fakeEntry('vv-checkpoint-dialog', false);
    expect(escRouteFor([card, dialog], {} as Node)?.id, '归栈顶对话框——卡 ⛔ 被 Esc deny').toBe('vv-checkpoint-dialog');
  });

  it('常态：对话框开着、焦点在面板里＝归它（栈顶即焦点层——收口后不变）', () => {
    const card = fakeEntry('approval-1', false);
    const dialog = fakeEntry('vv-checkpoint-dialog', true);
    expect(escRouteFor([card, dialog], {} as Node)?.id).toBe('vv-checkpoint-dialog');
  });

  it('焦点全不在册（palette/quickInput/编辑器）＝null 不抢（非模态语义保留）', () => {
    const card = fakeEntry('approval-1', false);
    const dialog = fakeEntry('vv-checkpoint-dialog', false);
    expect(escRouteFor([card, dialog], {} as Node)).toBeNull();
  });

  it('空栈／target null＝null', () => {
    expect(escRouteFor([], {} as Node)).toBeNull();
    expect(escRouteFor([fakeEntry('a', true)], null)).toBeNull();
  });

  it('三层各就各位：含焦点者在底、栈顶最新＝归栈顶（旧形「从顶找含焦点」会归底层）', () => {
    const a = fakeEntry('a', true);    // 底层含焦点——旧形路由会关它
    const b = fakeEntry('b', false);
    const c = fakeEntry('c', false);   // 栈顶（最新一层）
    expect(escRouteFor([a, b, c], {} as Node)?.id).toBe('c');
  });
});

describe('F19 接线源码钉：路由器与对话框两头都接上', () => {
  it('overlayStack：capture 路由器真消费 escRouteFor（归栈顶者 close＋stopPropagation）', () => {
    const src = read('src/app/overlayStack.ts');
    expect(src).toContain('const hit = escRouteFor(entries, ev.target as Node | null);');
    expect(src).toContain('ev.stopPropagation();');
    expect(src).toContain('hit.close();');
  });

  it('CheckpointInbox：会话内 region＋显式收起；⛔ 浮层栈与 Esc 监听', () => {
    const src = read('src/app/CheckpointInbox.tsx');
    expect(src).toContain('data-vv-cp-inbox=""');
    expect(src).toContain('role="region"');
    expect(src).toContain('data-vv-cp-close');
    expect(src).not.toContain('pushOverlay(');
    expect(src).not.toContain("addEventListener('keydown'");
  });
});

describe('F20 源码钉：落定以事件为准（CheckpointDock）', () => {
  const src = read('src/app/CheckpointDock.tsx');

  it('rewound 按 cpId 对账：他枪/迟到他枪 ⛔ 冒领（cpId 缺席＝旧 sidecar 形状照收）', () => {
    expect(src).toContain("if (typeof e.cpId === 'number' && e.cpId !== p.id) return;");
  });

  it('迟到 rewound 必须仍属当前选中会话（纯 helper 接线）', () => {
    expect(src).toContain('checkpointEventBelongsToConversation(e, p.binding, aiThreadStorage.scopeId)');
  });

  it('会话回滚先挂在途枪再发命令（同拍 rewound ⛔ 落空）', () => {
    const armed = src.indexOf('pending.current = request;');
    const sent = src.indexOf("desktopInvoke<string>('agent_oc_rewind'");
    expect(armed, '在途枪已登记').toBeGreaterThanOrEqual(0);
    expect(sent, '回滚命令已发出').toBeGreaterThan(armed);
  });

  it('15s timer 只喊一声——块内 ⛔ 撤 pending（迟到 rewound 要收）／⛔ 撤 busyId（在途是真状态）', () => {
    const from = src.indexOf('const timer = setTimeout');
    expect(from, 'timer 块在场').toBeGreaterThanOrEqual(0);
    const block = src.slice(from, src.indexOf('}, 15000);', from));
    expect(block, '还喊一声（⛔ 无声）').toContain('holdNote(');
    expect(block, '⛔ 撤 pending＝迟到 rewound 被丢（分叉起手式）').not.toContain('pending.current = null');
    expect(block, '⛔ 撤 busyId＝在途状态被假警报改写').not.toContain('setBusyId(null)');
  });
});

describe('F20 i18n：新句在册、旧句退役', () => {
  it('15s 慢回滚句 en 在册；旧「没等到落定」句零残留（孤儿键闸另有主）', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'会话回滚 15 秒还没完成——还在等（回滚慢不代表失败，完成后会自动更新）。':");
    expect(en).not.toContain('15 秒没等到落定');
  });
});
