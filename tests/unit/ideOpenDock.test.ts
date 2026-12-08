/**
 * 桌面宿主开格推送 → ideBus：compile.compileAndShow 的 canvas 与 MCP host.openDoc 的 doc init。
 * 台架＝EventTarget 充 window（⛔ jsdom——仓库台架同族形，见 dragOpen.test.ts）。
 */
// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { installIdeOpenIngress, __resetIdeOpenIngressForTest } from '../../src/app/ideOpenDock';
import { onIdeOpen, type IdeOpenDetail } from '../../src/app/ideBus';

describe('ideOpenDock：宿主开格推送 → ideBus 换格', () => {
  afterEach(() => {
    __resetIdeOpenIngressForTest();
    delete (globalThis as Record<string, unknown>).window;
  });

  it('MCP 开档的 doc init 折成 doc 请求，页签路径与标题跟宿主当前文档同源', () => {
    const host = new EventTarget();
    (globalThis as Record<string, unknown>).window = host;
    installIdeOpenIngress();
    const got: IdeOpenDetail[] = [];
    const off = onIdeOpen((d) => got.push(d));
    host.dispatchEvent(new MessageEvent('message', { data: {
      vvh: 'doc', op: 'init', docName: 'counter/counter_qdbg.djs', content: '{"cells":[]}',
    } }));
    expect(got).toEqual([{ kind: 'doc', path: 'counter/counter_qdbg.djs', name: 'counter/counter_qdbg.djs', focus: false, fromHostInit: true }]);
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'doc', op: 'init', content: '{}' } }));
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'doc', op: 'revert', docName: 'other.djs' } }));
    host.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'init', docName: 'other.djs' } }));
    expect(got.length, '缺 docName、revert 与别家信封不得冒充开档请求').toBe(1);
    off();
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
