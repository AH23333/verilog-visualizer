// 宿主 push → 画布指令 协议层的纯判据单测（不 import 任何 React 组件 / DOM）。
import { describe, expect, it } from 'vitest';
import {
  parseCanvasPush, canvasPushReply, waitCompiledCircuit,
  CANVAS_COMMANDS, CANVAS_PUSH_OPS, EXPORT_FORMATS,
  SIM_SPEED_MIN_MS, SIM_SPEED_MAX_MS,
} from '../../src/canvas/canvasCommands';

/** 造一条合法新包（默认推荐 op），overrides 覆盖任意字段。 */
function push(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { vvh: 'push', op: 'canvasCmd', cmd: 'simToggle', ...overrides };
}

describe('parseCanvasPush — 合法信封', () => {
  it('推荐 op=canvasCmd + 已知 cmd：解析出 cmd，args 为空对象、无 id', () => {
    expect(parseCanvasPush(push())).toEqual({ cmd: 'simToggle', args: {} });
  });

  it('带 id 与 args 时原样保留（含未知键＝忽略、不校验、不拒单）', () => {
    const r = parseCanvasPush(push({ op: 'sim', cmd: 'simToggle', id: 'req-7', args: { ms: 5, futureKey: 'x' } }));
    expect(r).toEqual({ id: 'req-7', cmd: 'simToggle', args: { ms: 5, futureKey: 'x' } });
  });

  it('域 op（sim/export/expr）同样接受，cmd 决定动作', () => {
    expect(parseCanvasPush(push({ op: 'expr', cmd: 'exprGenerate' }))?.cmd).toBe('exprGenerate');
    expect(parseCanvasPush(push({ op: 'export', cmd: 'exportNetlist' }))?.cmd).toBe('exportNetlist');
  });
});

describe('parseCanvasPush — 非法信封 / 未知值', () => {
  it('非对象、数组、vvh 非 push（含 res）一律返回 null', () => {
    for (const bad of [null, undefined, 42, 'x', [1, 2], { vvh: 'res', op: 'canvasCmd', cmd: 'simToggle' }, { op: 'canvasCmd', cmd: 'simToggle' }]) {
      expect(parseCanvasPush(bad)).toBeNull();
    }
  });

  it('未知 op 返回 null', () => {
    expect(parseCanvasPush(push({ op: 'compile' }))).toBeNull();
    expect(parseCanvasPush(push({ op: 'frobnicate' }))).toBeNull();
    expect(parseCanvasPush(push({ op: 7 }))).toBeNull();
  });

  it('未知 / 缺 / 非字符串 cmd 返回 null', () => {
    expect(parseCanvasPush(push({ cmd: 'frobnicate' }))).toBeNull();
    expect(parseCanvasPush(push({ cmd: 3 }))).toBeNull();
    expect(parseCanvasPush({ vvh: 'push', op: 'canvasCmd' })).toBeNull();
  });
});

describe('parseCanvasPush — 旧包兼容（返回 null＝落回旧接收臂，⛔ 被新层拦下）', () => {
  it('四种既有 op 的旧形状全部返回 null', () => {
    const legacy = [
      { vvh: 'push', op: 'compile', files: [], entryName: 'top.v' },
      { vvh: 'push', op: 'sim', action: 'togglePause' },
      { vvh: 'push', op: 'sim', action: 'stepOnce' },
      { vvh: 'push', op: 'export', format: 'svg' },
      { vvh: 'push', op: 'configChanged' },
    ];
    for (const d of legacy) expect(parseCanvasPush(d)).toBeNull();
  });

  it('compile/configChanged 刻意不在 op 白名单里', () => {
    expect(CANVAS_PUSH_OPS).not.toContain('compile');
    expect(CANVAS_PUSH_OPS).not.toContain('configChanged');
  });
});

describe('parseCanvasPush — simSpeed.ms 边界（1..2000 的有限数）', () => {
  it('端点与区间内有限数通过', () => {
    for (const ms of [SIM_SPEED_MIN_MS, 10, 10.5, 999, SIM_SPEED_MAX_MS]) {
      expect(parseCanvasPush(push({ cmd: 'simSpeed', args: { ms } }))).toEqual({ cmd: 'simSpeed', args: { ms } });
    }
  });

  it('越界 / 非有限 / 非数 / 缺参全部拒（整包 null）', () => {
    for (const args of [
      { ms: 0 }, { ms: -1 }, { ms: 2001 }, { ms: NaN }, { ms: Infinity },
      { ms: -Infinity }, { ms: '10' }, { ms: null }, { ms: {} }, {},
    ]) {
      expect(parseCanvasPush(push({ cmd: 'simSpeed', args }))).toBeNull();
    }
  });

  it('simSpeed 的校验不误伤其它指令（simToggle 带任意 ms 仍合法）', () => {
    expect(parseCanvasPush(push({ cmd: 'simToggle', args: { ms: 'not-a-number' } }))?.cmd).toBe('simToggle');
  });
});

describe('parseCanvasPush — export format 白名单', () => {
  it('白名单内三个值通过，缺席也通过（按 cmd 隐含格式）', () => {
    for (const fmt of EXPORT_FORMATS) {
      expect(parseCanvasPush(push({ cmd: 'exportSvg', args: { format: fmt } }))?.cmd).toBe('exportSvg');
    }
    expect(parseCanvasPush(push({ cmd: 'exportJson' }))?.cmd).toBe('exportJson');
    expect(parseCanvasPush(push({ cmd: 'exportNetlist', args: { note: 'keep-me' } }))?.cmd).toBe('exportNetlist');
  });

  it('白名单外的 format（含非字符串）拒单', () => {
    for (const format of ['png', 'verilog', 'v', 'SVG', 3, null, {}]) {
      expect(parseCanvasPush(push({ cmd: 'exportSvg', args: { format } }))).toBeNull();
    }
  });

  it('format 校验只作用于 export 系，sim 系带坏 format 仍合法', () => {
    expect(parseCanvasPush(push({ cmd: 'simStep', args: { format: 'png' } }))?.cmd).toBe('simStep');
  });
});

describe('canvasPushReply — 回执形状（宿主按 vvh=res && op=canvasAck && id 接）', () => {
  it('带 id / ok:true / payload：字段精确', () => {
    expect(canvasPushReply({ id: 'req-7' }, true, { savedAs: 'a.svg' })).toEqual({
      vvh: 'res', op: 'canvasAck', id: 'req-7', ok: true, payload: { savedAs: 'a.svg' },
    });
  });

  it('不带 id 省略 id 键；ok:false 带 reason；payload 缺省为空对象', () => {
    expect(canvasPushReply({ cmd: 'simReset', args: {} }, false, { reason: 'unsupported' })).toEqual({
      vvh: 'res', op: 'canvasAck', ok: false, payload: { reason: 'unsupported' },
    });
    expect(canvasPushReply(null, true)).toEqual({ vvh: 'res', op: 'canvasAck', ok: true, payload: {} });
  });

  it('id 来自解析结果且 payload 被浅拷贝（改原对象不污染回执）', () => {
    const parsed = parseCanvasPush(push({ id: 'z', cmd: 'simToggle' }));
    const p = { n: 1 };
    const reply = canvasPushReply(parsed, true, p);
    p.n = 2;
    expect(reply.id).toBe('z');
    expect(reply.payload).toEqual({ n: 1 });
  });
});

describe('枚举稳定性', () => {
  it('CANVAS_COMMANDS 恰含 10 个指令，且 parse 认得每一个', () => {
    expect(CANVAS_COMMANDS).toHaveLength(10);
    for (const cmd of CANVAS_COMMANDS) {
      const args = cmd === 'simSpeed' ? { ms: 10 } : {};
      expect(parseCanvasPush(push({ cmd, args }))?.cmd).toBe(cmd);
    }
  });
});

describe('waitCompiledCircuit — R629 等出图闸（火忘编译×copy 竞态治本）', () => {
  it('没编译任务＝当场 no-job（⛔ 白等预算）', async () => {
    const r = await waitCompiledCircuit({ hasCircuit: () => false, isCompiling: () => false, hasJob: () => false }, 5000, 50, 100);
    expect(r).toBe('no-job');
  });
  it('编译进行中→第 3 拍出图＝ready', async () => {
    let calls = 0;
    const r = await waitCompiledCircuit({
      hasCircuit: () => ++calls >= 3,
      isCompiling: () => true,
      hasJob: () => true,
    }, 5000, 20, 100000);
    expect(r).toBe('ready');
    expect(calls).toBeGreaterThanOrEqual(3);
  });
  it('编译终局失败（不在跑且过出闸窗）＝compile-failed 立断，⛔ 陪跑到预算', async () => {
    const started = Date.now();
    const r = await waitCompiledCircuit({ hasCircuit: () => false, isCompiling: () => false, hasJob: () => true }, 8000, 40, 300);
    expect(r).toBe('compile-failed');
    expect(Date.now() - started).toBeLessThan(2500);
  });
  it('一直在编但预算吃满＝wait-budget（画布活着可重试形）', async () => {
    const r = await waitCompiledCircuit({ hasCircuit: () => false, isCompiling: () => true, hasJob: () => true }, 500, 40, 10);
    expect(r).toBe('wait-budget');
  });
});
