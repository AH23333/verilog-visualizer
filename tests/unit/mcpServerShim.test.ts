// MCP 桥（mcp/mcp-server.cjs）纯函数层行为钉——直接 require 真身（⛔ 抄件）。
// 此前覆盖只有源码锚点锁（byteUnits/contractReaders/mcpBridge 三处钉"那段代码还在"）与真机冒烟，
// 纯函数的运行时行为（中文分帧、越帽丢行、滞流清空、annotations 折法）没有直测。
// 钉的是既有纪律的运行时形状：R269 字节分帧、MAX_LINE 帽与 stalled 清空、N1 保守 annotations。
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const shim = require(join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs')) as {
  pipeNameFor: (root: string) => string;
  takeInbound: (state: { pending: Buffer }, chunk: Buffer) => { lines: string[]; overs: number; stalled: boolean };
  MAX_LINE: number;
  annotationsFor: (t: { id: string; perm?: string; sideEffects?: string; idempotent?: boolean }) => Record<string, boolean>;
  DESTRUCTIVE_TOOLS: Set<string>;
};

const enc = (s: string) => Buffer.from(s, 'utf8');

describe('takeInbound：字节级分帧（R269——中文被两块管道写切开 ⛔ 再出 U+FFFD）', () => {
  it('多字节字符跨两块写切开＝仍拼回一颗完整行，零坏字', () => {
    const line = '{"jsonrpc":"2.0","method":"ping","note":"中文注释"}';
    const bytes = Buffer.concat([enc(line), Buffer.from([0x0a])]);
    // 找一个落在多字节字符中间的切点（"中" U+4E2D 在 utf8 占 3 字节）
    const zhByteAt = bytes.indexOf(enc('中')[0]);
    const cut = zhByteAt + 1; // 切在「中」的第 1/2 字节之间
    const state = { pending: Buffer.alloc(0) };
    const r1 = shim.takeInbound(state, bytes.subarray(0, cut));
    expect(r1.lines).toEqual([]);
    const r2 = shim.takeInbound(state, bytes.subarray(cut));
    expect(r2.lines).toEqual([line]);
    expect(r2.lines[0]).not.toContain('\uFFFD');
    expect(r2.overs).toBe(0);
    expect(r2.stalled).toBe(false);
    // 反向自证：旧形（每块各 toString 再累加）对这同一份输入必产 U+FFFD——证明本格不是空转绿
    const naive = bytes.subarray(0, cut).toString('utf8') + bytes.subarray(cut).toString('utf8');
    expect(naive).toContain('\uFFFD');
  });

  it('单行越 MAX_LINE 帽＝整行丢下计 overs，后续合帽行照收（⛔ 连坐）', () => {
    const big = 'x'.repeat(shim.MAX_LINE + 8);
    const state = { pending: Buffer.alloc(0) };
    const r = shim.takeInbound(state, Buffer.concat([enc(big + '\n'), enc('{"ok":1}\n')]));
    expect(r.overs).toBe(1);
    expect(r.lines).toEqual(['{"ok":1}']);
  });

  it('一路没换行且缓冲越两倍帽＝stalled 真、缓冲清空，下一行重新起头', () => {
    const state = { pending: Buffer.alloc(0) };
    const r1 = shim.takeInbound(state, enc('y'.repeat(shim.MAX_LINE * 2 + 1)));
    expect(r1.stalled).toBe(true);
    expect(state.pending.byteLength).toBe(0);
    const r2 = shim.takeInbound(state, enc('{"fresh":true}\n'));
    expect(r2.lines).toEqual(['{"fresh":true}']);
    expect(r2.stalled).toBe(false);
  });

  it('空行与纯空白行⛔ 进 lines（trim 后为空即丢），多行一帧按序出', () => {
    const state = { pending: Buffer.alloc(0) };
    const r = shim.takeInbound(state, enc('{"a":1}\n\n   \n{"b":2}\n'));
    expect(r.lines).toEqual(['{"a":1}', '{"b":2}']);
  });
});

describe('pipeNameFor：与 mcpBridge.ts／mcpserver.rs 逐字同算法（规范化三步→sha1 前 12）', () => {
  it('反斜杠归一＋去尾斜杠＋小写后取 sha1 前 12，win32 得命名管道路径', () => {
    const root = 'D:\\Proj\\Demo\\';
    const norm = root.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const expectHash = createHash('sha1').update(norm).digest('hex').slice(0, 12);
    const name = shim.pipeNameFor(root);
    expect(name).toContain(expectHash);
    if (process.platform === 'win32') expect(name).toBe(`\\\\.\\pipe\\vv-mcp-${expectHash}`);
  });
  it('尾斜杠多寡与大小写不同＝同一颗管（同工程的两种写法不劈叉）', () => {
    expect(shim.pipeNameFor('D:\\Proj\\Demo')).toBe(shim.pipeNameFor('d:/proj/demo/'));
  });
});

describe('annotationsFor（N1 保守折法：标错＝虚假安全感，宁缺 ⛔ 滥）', () => {
  it('readOnlyHint ⇔ perm=read ∧ sideEffects=none（一颗不满足就不标）', () => {
    expect(shim.annotationsFor({ id: 'res.listProject', perm: 'read', sideEffects: 'none' }).readOnlyHint).toBe(true);
    expect(shim.annotationsFor({ id: 'fs.writeTextFile', perm: 'write', sideEffects: 'fs' }).readOnlyHint).toBeUndefined();
    expect(shim.annotationsFor({ id: 'x.partial', perm: 'read', sideEffects: 'net' }).readOnlyHint).toBeUndefined();
  });
  it('destructiveHint 只在册四颗；fs.rename／fs.import 工程外面由动态 HITL 兜，静态卡 ⛔ 标', () => {
    expect([...shim.DESTRUCTIVE_TOOLS].sort()).toEqual(['fs.delete', 'fs.move', 'fs.writeTextFile', 'sys.exec']);
    for (const id of shim.DESTRUCTIVE_TOOLS) {
      expect(shim.annotationsFor({ id, perm: 'write', sideEffects: 'fs' }).destructiveHint).toBe(true);
    }
    expect(shim.annotationsFor({ id: 'fs.rename', perm: 'write', sideEffects: 'fs' }).destructiveHint).toBeUndefined();
    expect(shim.annotationsFor({ id: 'fs.import', perm: 'write', sideEffects: 'fs' }).destructiveHint).toBeUndefined();
  });
  it('idempotentHint ⇔ 契约 idempotent=true；openWorldHint 只给 sys.exec', () => {
    expect(shim.annotationsFor({ id: 'sys.ping', perm: 'read', sideEffects: 'none', idempotent: true }).idempotentHint).toBe(true);
    expect(shim.annotationsFor({ id: 'sys.ping', perm: 'read', sideEffects: 'none' }).idempotentHint).toBeUndefined();
    expect(shim.annotationsFor({ id: 'sys.exec', perm: 'write', sideEffects: 'proc' }).openWorldHint).toBe(true);
    expect(shim.annotationsFor({ id: 'res.listProject', perm: 'read', sideEffects: 'none' }).openWorldHint).toBeUndefined();
  });
});

describe('require 无副作用（台架直取算法的纪律：主循环守卫在场）', () => {
  it('被 require 时 ⛔ 起服务、⛔ 吃 stdin——只交算法出口', () => {
    // 本测试文件自身就是证据：若守卫失守（require 即起桥），vitest worker 会被 stdin 监听吊住。
    // 这里再钉一颗形状钉：守卫语句在场（与 byteUnits 锚点互补——那颗钉入站形，这颗钉出口形）。
    const src = require('node:fs').readFileSync(join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs'), 'utf8') as string;
    expect(src).toContain('if (require.main !== module) return;');
    expect(typeof shim.takeInbound).toBe('function');
    expect(typeof shim.pipeNameFor).toBe('function');
    expect(shim.MAX_LINE).toBe(1024 * 1024);
  });
});
