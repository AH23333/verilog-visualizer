// @vitest-environment node
// R502 A1：画布回执等待表（扩展壳）——sim.* 六颗的回程路。宿主把 canvasCmd push 给活画布，
// 画布执行完经 vvh_request 发回 {vvh:'res', op:'canvasAck', id, ok, payload}；
// 等待侧（toolsDomain 的 sim.* handler）按 id 配对、5000ms 帽超时拒 TOOL_TIMEOUT（⛔ 永久挂）。
// 与桌面壳的 src-tauri/src/canvas_ack.rs 同构（tauriMirror 的画布回执帽那格钉两壳 5000ms 同数）。
import { describe, it, expect, vi, beforeEach } from 'vitest';

type CanvasAck = typeof import('../../extension/src/canvasAck');
let mod: CanvasAck;

beforeEach(async () => {
  vi.resetModules();
  mod = await import('../../extension/src/canvasAck');
});

describe('R502 A1 画布回执等待表（扩展壳）', () => {
  it('帽是颗有名字的常数 5000ms（两壳同数：桌面 CANVAS_ACK_TIMEOUT_MS 由 tauriMirror 那格钉）', () => {
    expect(mod.ACK_TIMEOUT_MS).toBe(5000);
  });

  it('配对：先等后递，resolve 到回执本体（ok:true 连 payload 原样到）', async () => {
    const p = mod.waitForCanvasAck('ack-1');
    const delivered = mod.deliverCanvasAck({ vvh: 'res', op: 'canvasAck', id: 'ack-1', ok: true, payload: { live: true } });
    expect(delivered, '递送要报 true（等者在场）').toBe(true);
    await expect(p).resolves.toEqual({ ok: true, payload: { live: true } });
  });

  it('递送只认 vvh=res＋op=canvasAck＋非空 string id（别家消息⛔ 误吞等待者）', async () => {
    const p = mod.waitForCanvasAck('ack-2');
    const bads: unknown[] = [
      { vvh: 'req', op: 'canvasAck', id: 'ack-2', ok: true },            // 上行请求形状（⛔ 配对）
      { vvh: 'res', op: '别的', id: 'ack-2', ok: true },                  // 别家 op
      { vvh: 'res', op: 'canvasAck', ok: true },                          // 无 id（未点名的自报 ack）
      { vvh: 'res', op: 'canvasAck', id: 42, ok: true },                  // id 非串
      { vvh: 'res', op: 'canvasAck', id: '', ok: true },                  // 空串 id
      { vvh: 'res', op: 'canvasAck', id: '没人在等', ok: true },           // 无等待者＝静默丢（false ⛮ throw）
      'not-even-an-object',
    ];
    for (const bad of bads) expect(mod.deliverCanvasAck(bad)).toBe(false);
    // 上面任何一颗若误吞了等待者，这发真回执就只能拿到 false——配对性由这一发反证。
    expect(mod.deliverCanvasAck({ vvh: 'res', op: 'canvasAck', id: 'ack-2', ok: false, payload: { reason: '画布不在' } })).toBe(true);
    await expect(p).resolves.toEqual({ ok: false, payload: { reason: '画布不在' } });
  });

  it('超时：到 5000ms 帽无人回＝ToolError TOOL_TIMEOUT（⛔ 永久挂骗调用方）', async () => {
    vi.useFakeTimers();
    try {
      const p = mod.waitForCanvasAck('ack-3');
      const assertion = expect(p).rejects.toMatchObject({ code: 'TOOL_TIMEOUT' });
      await vi.advanceTimersByTimeAsync(mod.ACK_TIMEOUT_MS);
      await assertion;
      // 帽后清场：迟到的回执再递＝false（等待者已销账，⛔ 僵尸复配）。
      expect(mod.deliverCanvasAck({ vvh: 'res', op: 'canvasAck', id: 'ack-3', ok: true })).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('一次性：同 id 第二发递送＝false（回执⛔ 双花）', async () => {
    const p = mod.waitForCanvasAck('ack-4');
    expect(mod.deliverCanvasAck({ vvh: 'res', op: 'canvasAck', id: 'ack-4', ok: true })).toBe(true);
    await p;
    expect(mod.deliverCanvasAck({ vvh: 'res', op: 'canvasAck', id: 'ack-4', ok: true })).toBe(false);
  });
});
