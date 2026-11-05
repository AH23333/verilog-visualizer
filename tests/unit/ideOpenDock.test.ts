/**
 * §2.3 第二梯队 13/13（compile.compileAndShow 前端翼）：ideOpenDock 把宿主推送折成 ideBus 打开请求。
 * 台架＝EventTarget 充 window（⛔ jsdom——仓库台架同族形，见 dragOpen.test.ts）；
 * 反向自证：摘 install 里的 kind/src 判据（来者不拒）⇒ 第二颗断言红。
 */
// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { installIdeOpenIngress, __resetIdeOpenIngressForTest } from '../../src/app/ideOpenDock';
import { onIdeOpen, type IdeOpenDetail } from '../../src/app/ideBus';

describe('ideOpenDock：宿主 ideOpen 推送 → ideBus 换格（compile.compileAndShow 桌面效应缝）', () => {
  afterEach(() => {
    __resetIdeOpenIngressForTest();
    delete (globalThis as Record<string, unknown>).window;
  });

  it('canvas 推送折成 requestIdeOpen（src/name 同串）；陌生信封与别家 op 一律⛔ 收', () => {
    const host = new EventTarget();
    (globalThis as Record<string, unknown>).window = host;
    installIdeOpenIngress();
    const got: IdeOpenDetail[] = [];
    const off = onIdeOpen((d) => got.push(d));
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'ideOpen', kind: 'canvas', src: 'top.v' } }));
    expect(got).toEqual([{ kind: 'canvas', src: 'top.v', name: 'top.v' }]);
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'notice', kind: 'outsideSuccess' } }));
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'ideOpen', kind: 'doc', src: 'x.djs' } }));
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'req', op: 'ideOpen', kind: 'canvas', src: 'y.v' } }));
    expect(got.length, '别家 op/非 canvas/非 push 一律⛔ 折（⛔ 来者不拒）').toBe(1);
    off();
  });
});
