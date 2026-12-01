// @vitest-environment node
// R632：回执来源章——sim.* 双画布「先到者赢」保留（R530 X24 真广播设计），但每发 ack 的
// payload.canvas 具名执行者，调用方不再盲吃来源（R630 副案根子：沙盒空炮被编译画布 ack
// 掩盖＝回执无从分辨是谁家的步）。执行侧盖章＝canvasPushReply 第 4 参；两壳（Rust/扩展）
// 透传零动；文面三处随动（Rust desc/schema・扩展 shell・i18n）。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canvasPushReply } from '../../src/canvas/canvasCommands';

describe('R632 canvasPushReply 来源章', () => {
  it('① 盖章形：payload.canvas 随回执落款，id/ok 语义原样', () => {
    const ack = canvasPushReply({ id: 't-1' }, true, { written: ['a.djs'] }, 'compile');
    expect(ack.id).toBe('t-1');
    expect(ack.ok).toBe(true);
    expect(ack.payload).toEqual({ written: ['a.djs'], canvas: 'compile' });
  });

  it('② 不盖章＝老形状零漂移（canvas 参数可选・存量调用面不破）', () => {
    const ack = canvasPushReply({ id: 't-2' }, false, { reason: 'unsupported' });
    expect(ack.payload).toEqual({ reason: 'unsupported' });
    expect('canvas' in ack.payload).toBe(false);
  });

  it('③ 章子压过 payload 同名键（执行者身份不容 payload 顶）', () => {
    const ack = canvasPushReply({}, true, { canvas: 'sandbox' }, 'compile');
    expect(ack.payload.canvas).toBe('compile');
  });

  it('④ 源码钉：两画布全部回执调用点带章（CanvasApp 三发 compile・SandboxCanvas 一发 sandbox）', () => {
    const root = join(__dirname, '..', '..');
    const ca = readFileSync(join(root, 'src', 'canvas', 'CanvasApp.tsx'), 'utf8');
    const sb = readFileSync(join(root, 'src', 'components', 'SandboxCanvas.tsx'), 'utf8');
    const calls = (src: string) => src.match(/canvasPushReply\(/g)?.length ?? 0;
    expect(calls(ca)).toBe(3);
    expect(ca.match(/'compile'\)\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(calls(sb)).toBe(1);
    expect(sb).toContain("canvasPushReply(p, ok, payload, 'sandbox')");
  });

  it('⑤ 文面钉：两壳 sim 面都宣示 payload.canvas 来源（Rust＋扩展 shell 同词）', () => {
    const root = join(__dirname, '..', '..');
    const rs = readFileSync(join(root, 'src-tauri', 'src', 'mcpserver.rs'), 'utf8');
    const ext = readFileSync(join(root, 'extension', 'src', 'toolsDomain.ts'), 'utf8');
    const phrase = 'payload.canvas';
    expect(rs.split(phrase).length - 1).toBeGreaterThanOrEqual(5); // 2 desc＋3 schema
    expect(ext.split(phrase).length - 1).toBeGreaterThanOrEqual(8); // 2 desc＋6 schema＋注释
  });
});
