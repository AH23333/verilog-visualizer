/**
 * 会话内审批回执证人：
 *  ① inline store 行为：去重、replying 防重点、成功收卡并广播、失败留脸、多卡不排队；
 *  ② AgentApprovalInbox 接线：禁用钮、失败脸、非模态语义、当前会话面显示；
 *  ③ approvalSettledLedger：两 dock 查账＋结算两臂记账；
 *  ④ 两条真实 bridge reply 路径仍发往同一 inline 收件箱；
 *  ⑤ en 键在册。
 * vitest 环境＝node（无 jsdom）⇒ React 接线走源码钉，store 行为真 import 真跑。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeAgentApproval: vi.fn(() => Promise.resolve({ resolved: true })),
  bridgeAgentApprovalChoice: vi.fn(() => Promise.resolve({ resolved: true })),
}));

import {
  claimApprovalSurface, dismissInlineApproval, getApprovalSurfaceSnapshot, getInlineApprovalSnapshot,
  installApprovalDock, onApprovalSettled, presentApprovalCard, replyInlineApproval, type ApprovalReplySettle,
} from '../../src/lib/host/approvalClient';

const read = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

const card = (id: string, onReply: (value: string, settle: ApprovalReplySettle) => void = () => {}) => ({
  id, tool: 'test.tool', title: '测试审批', detail: '测试正文', buttons: [{ value: 'allow', label: '允许', primary: true }], onReply,
});

const idsOf = (prefix: string): string[] => getInlineApprovalSnapshot()
  .map((record) => record.opts.id)
  .filter((id) => id.startsWith(prefix));

describe('① 会话内审批 store：去重、防重点、结算与失败脸', () => {
  it('重复事件只留一颗；成功回执收卡、广播并拦住同 id 重投', () => {
    const id = 'inline-ok';
    const onReply = vi.fn((_value: string, settle: ApprovalReplySettle) => settle.ok());
    let settled: { approvalId: string; response: string } | null = null;
    const off = onApprovalSettled((info) => { settled = info; });
    presentApprovalCard(card(id, onReply));
    presentApprovalCard(card(id, onReply));
    expect(idsOf('inline-ok')).toEqual([id]);
    replyInlineApproval(id, 'allow');
    expect(onReply).toHaveBeenCalledTimes(1);
    expect(idsOf('inline-ok')).toEqual([]);
    expect(settled).toEqual({ approvalId: id, response: 'allow' });
    presentApprovalCard(card(id, onReply));
    expect(idsOf('inline-ok')).toEqual([]);
    off();
  });

  it('回执未落地时保持 replying；重复点击不产生第二次 onReply', () => {
    const id = 'inline-replying';
    let settle: ApprovalReplySettle | undefined;
    const onReply = vi.fn((_value: string, handle: ApprovalReplySettle) => { settle = handle; });
    presentApprovalCard(card(id, onReply));
    replyInlineApproval(id, 'allow');
    expect(getInlineApprovalSnapshot().find((record) => record.opts.id === id)?.phase).toBe('replying');
    replyInlineApproval(id, 'allow');
    expect(onReply).toHaveBeenCalledTimes(1);
    settle!.ok();
    expect(idsOf('inline-replying')).toEqual([]);
  });

  it('失败回执原位留错误脸；知道了才移除', () => {
    const id = 'inline-fail';
    presentApprovalCard(card(id, (_value, settle) => settle.fail(Object.assign(new Error('桥死'), { code: 'HANDLER_ERROR' }))));
    replyInlineApproval(id, 'allow');
    const record = getInlineApprovalSnapshot().find((item) => item.opts.id === id);
    expect(record?.phase).toBe('error');
    expect(record?.error).toContain('HANDLER_ERROR');
    dismissInlineApproval(id);
    expect(idsOf('inline-fail')).toEqual([]);
  });

  it('54-1 未确认送达：卡转失败脸但⛔记结算账，原按钮仍可重试（重试成功才收卡）', () => {
    const id = 'inline-unknown';
    const onReply = vi.fn((_value: string, settle: ApprovalReplySettle) => {
      if (onReply.mock.calls.length === 1) settle.unknown(new Error('回执超时'));
      else settle.ok();
    });
    presentApprovalCard(card(id, onReply));
    replyInlineApproval(id, 'allow');
    const first = getInlineApprovalSnapshot().find((item) => item.opts.id === id);
    expect(first?.phase).toBe('error');
    expect(first?.error).toContain('回执超时');
    replyInlineApproval(id, 'allow');
    expect(onReply).toHaveBeenCalledTimes(2);
    expect(idsOf('inline-unknown')).toEqual([]);
  });

  it('会话内多卡全部呈现；结算一颗只移除该颗，不设视口帽或等待队列', () => {
    const ids = ['inline-many-a', 'inline-many-b', 'inline-many-c'];
    for (const id of ids) presentApprovalCard(card(id, (_value, settle) => settle.ok()));
    expect(idsOf('inline-many-')).toEqual(ids);
    replyInlineApproval(ids[1], 'allow');
    expect(idsOf('inline-many-')).toEqual([ids[0], ids[2]]);
    for (const id of ids) dismissInlineApproval(id);
  });
});

describe('①b 宿主超时/abort 结算广播：摘卡、广播、重投不复活', () => {
  it('同 id 结算先于去重闸；pending 与失败脸都被摘掉，重投不复活', () => {
    class FakeWindow extends EventTarget {}
    (globalThis as { window?: unknown }).window = new FakeWindow();
    installApprovalDock();
    const push = (event: Record<string, unknown>): void => {
      (globalThis as { window: EventTarget }).window.dispatchEvent(new MessageEvent('message', {
        data: { vvh: 'push', op: 'approval', event },
      }));
    };
    const settled: { approvalId: string; response: string }[] = [];
    const off = onApprovalSettled((info) => { settled.push(info); });
    const id = 'host-timeout-card';
    push({ approvalId: id, tool: 'fs.delete', facts: { kind: 'delete', target: 'x.v' } });
    expect(idsOf(id)).toEqual([id]);
    push({ approvalId: id, response: 'deny' });
    expect(idsOf(id)).toEqual([]);
    expect(settled).toEqual([{ approvalId: id, response: 'deny' }]);
    push({ approvalId: id, tool: 'fs.delete', facts: { kind: 'delete', target: 'x.v' } });
    expect(idsOf(id)).toEqual([]);

    const failedId = 'host-settle-error-card';
    presentApprovalCard(card(failedId, (_value, settle) => settle.fail(Object.assign(new Error('桥死'), { code: 'HANDLER_ERROR' }))));
    replyInlineApproval(failedId, 'allow');
    expect(getInlineApprovalSnapshot().find((record) => record.opts.id === failedId)?.phase).toBe('error');
    push({ approvalId: failedId, response: 'allow' });
    expect(idsOf(failedId)).toEqual([]);
    expect(settled.at(-1)).toEqual({ approvalId: failedId, response: 'allow' });
    off();
  });
});

describe('② AgentApprovalInbox 接线（⛔ 右下角 DOM 浮卡回潮）', () => {
  const client = read('src/lib/host/approvalClient.ts');
  const inbox = read('src/app/AgentApprovalInbox.tsx');

  it('settle 双口协议仍在；replying 相位禁用钮且卡不提前移除', () => {
    expect(client).toContain('export interface ApprovalReplySettle');
    expect(client).toContain('onReply: (value: string, settle: ApprovalReplySettle) => void');
    expect(client).toContain("inlineApprovals.set(id, { ...record, phase: 'replying', response: value });");
    expect(inbox).toContain('const busy = record.phase === \'replying\';');
    expect(inbox).toContain('disabled={busy}');
  });

  it('失败脸：标题/fail-closed 注/错误码/知道了钮都在 React 卡面', () => {
    expect(inbox).toContain("t('⚠ 审批结果发送失败')");
    expect(inbox).toContain("t('审批应答没有送达审批服务——超时后会自动拒绝。')");
    expect(inbox).toContain('{errorText(record.error)}');
    expect(inbox).toContain("button={{ value: 'dismiss', label: t('知道了') }}");
    expect(inbox).toContain('onClick={() => dismissInlineApproval(record.opts.id)}');
  });

  it('失败脸不再把桥侧/fail-closed 念给用户', () => {
    const strings = [...inbox.matchAll(/t\('([^']*)'/g)].map((m) => m[1]);
    const jargon = strings.filter((s) => s.includes('桥侧') || s.includes('fail-closed'));
    expect(jargon, `内部术语漏到审批卡：${jargon.join(' / ')}`).toEqual([]);
  });

  it('非模态会话内 group＋aria 标题；只渲染当前操作面', () => {
    expect(inbox).toContain('role="group"');
    expect(inbox).toContain('aria-labelledby={titleId}');
    expect(inbox).toContain('data-vv-approval-state={record.phase}');
    expect(inbox).toContain('if (surface !== surfaceId || records.length === 0) return null;');
    expect(inbox).toContain('data-vv-approval-inbox={surfaceId}');
  });

  it('审批客户端不再创建 DOM，也不接 overlayStack/Esc 台账', () => {
    expect(client).not.toContain('document.');
    for (const symbol of ['pushOverlay', 'popOverlay', 'OVERLAY_LAYERS', 'claimEsc', 'releaseEsc', 'showApprovalCard']) {
      expect(client).not.toContain(symbol);
    }
    expect(inbox).not.toContain('pushOverlay');
    expect(inbox).not.toContain('claimEsc');
  });
});

describe('③ settledIds→approvalSettledLedger（重载/逐出后桥侧重投⛔ 鬼卡）', () => {
  const client = read('src/lib/host/approvalClient.ts');
  it('两 dock 都查账＋inline 结算两臂（ok/fail）都记账', () => {
    expect(client).toContain("import { isSettled, markSettled } from './approvalSettledLedger';");
    expect(client).toContain('if (isSettled(e.approvalId)) return;');
    expect(client).toContain('if (isSettled(cardId)) return;');
    expect(client.match(/markSettled\(id\);/g)).toHaveLength(2);
  });
  it('持久段在册：localStorage 落账＋帽 400＋TTL 30min', () => {
    const ledger = read('src/lib/host/approvalSettledLedger.ts');
    expect(ledger).toContain("const SETTLED_KEY = 'vv-ai-approval-settled';");
    expect(ledger).toContain('export const SETTLED_IDS_CAP = 400;');
    expect(ledger).toContain('export const SETTLED_TTL_MS = 30 * 60 * 1000;');
  });
});

describe('④ 两条问询都发布到会话内收件箱', () => {
  it('两 dock 各 present 一张；MCP 两路与 opencode command 都走真实回执结算', () => {
    const client = read('src/lib/host/approvalClient.ts');
    const docks = client.slice(client.indexOf('export function installApprovalDock'));
    expect(docks.match(/presentApprovalCard\(\{/g)).toHaveLength(2);
    expect(docks).toContain('bridgeAgentApprovalChoice(e.approvalId, value).then(() => settle.ok()).catch(swallow)');
    expect(docks).toContain("bridgeAgentApproval(e.approvalId, value === 'allow').then(() => settle.ok()).catch(swallow)");
    expect(docks).toContain('if (shouldSwallowApprovalReplyError(err)) { settle.ok(); return; }');
    expect(docks).toContain("desktopInvoke('agent_oc_reply', {");
    expect(docks).toContain('approvalId: e.approvalId');
    expect(docks).toContain('response: value');
    expect(docks).toContain('...(e.ocSessionId ? { ocSessionId: e.ocSessionId } : {})');
    expect(docks).toContain("if (e.type === 'approval-settled')");
    expect(docks).toContain('const hit = finishAck(e.approvalId);');
    expect(docks).toContain('hit.settle.ok()');
    expect(docks).toContain('OC_REPLY_ACK_TIMEOUT_MS');
    const ocDock = client.slice(client.indexOf('export function installOcApprovalDock'));
    expect(ocDock).not.toContain('.then(() => settle.ok())');
  });
  it('两套会话面只有当前操作面显示审批卡', () => {
    claimApprovalSurface('aipanel');
    expect(getApprovalSurfaceSnapshot()).toBe('aipanel');
    claimApprovalSurface('chatpanel');
    expect(getApprovalSurfaceSnapshot()).toBe('chatpanel');
    claimApprovalSurface('aipanel');
  });
});

describe('⑤ en 键在册（失败脸与送达中）', () => {
  it('React 失败脸使用的键已登记', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'⚠ 审批结果发送失败':");
    expect(en).toContain("'审批应答没有送达审批服务——超时后会自动拒绝。':");
    expect(en).toContain("'错误码：{code}':");
    expect(en).toContain("'（无错误详情）':");
    expect(en).toContain("'知道了':");
  });
});
