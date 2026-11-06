// agentHost.run 的事件过滤证人（2026-11-06·DT-2 探针 D 路实锤的修）：
// 空 sid 的 error 事件必须放行——sidecar 启动期夭亡（server 起即夭/握手未成）天然空 sid，
// 过滤丢掉＝用户只看到「sidecar 未在跑」、看不到「opencode server 退出（code 1）：Cannot find module…」那颗原因。
// 形状零改动（sessionId 键照样在、值照样空串）；判据主人＝acceptsRunEvent（agentHost.ts）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { acceptsRunEvent } from '../../src/lib/host/agentHost';

describe('acceptsRunEvent：run 流过滤（本轮 sid 才收；空 sid error 放行）', () => {
  it('① 本轮 sid＝收（text/error/done 同律）', () => {
    expect(acceptsRunEvent('s1', { sessionId: 's1', type: 'text' })).toBe(true);
    expect(acceptsRunEvent('s1', { sessionId: 's1', type: 'error' })).toBe(true);
    expect(acceptsRunEvent('s1', { sessionId: 's1', type: 'done' })).toBe(true);
  });

  it('② 别轮 sid＝丢（error 也丢——别轮的错误别轮的 run 收）', () => {
    expect(acceptsRunEvent('s1', { sessionId: 's2', type: 'text' })).toBe(false);
    expect(acceptsRunEvent('s1', { sessionId: 's2', type: 'error' })).toBe(false);
  });

  it('③ 空 sid 的 error＝放行（启动期夭亡的原因行上得了屏——D 路读数的正主）', () => {
    expect(acceptsRunEvent('s1', { sessionId: '', type: 'error' })).toBe(true);
  });

  it('④ 反向自证钉：空 sid 的非 error（text/done/tool_use）照丢——放行支只开 error 一道缝，过滤没整体瘫', () => {
    expect(acceptsRunEvent('s1', { sessionId: '', type: 'text' })).toBe(false);
    expect(acceptsRunEvent('s1', { sessionId: '', type: 'done' })).toBe(false);
    expect(acceptsRunEvent('s1', { sessionId: '', type: 'tool_use' })).toBe(false);
  });
});
