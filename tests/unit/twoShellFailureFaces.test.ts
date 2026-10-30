// R304／#197：两壳**失败回包**成对尺——同一行非法请求喂两具壳的桥入口镜像，比 `ok:false` 那张信封。
//
// 为什么单独问失败面：成功面的键集由 R303 那把尺罩住了，而 agent 拿到一句拒绝时读的是**另一张脸**——
// 码（下一步的类别）・句子（这一枪哪颗错了）・`traceId`（去账里查这一笔）・`hint`（怎么修）。
// 少一颗，两具壳的修法就不一样：#119（桌面信封缺 `hint`）与 #184（空名那支⛔ 还 `id`）都是这一族的脸，
// 而它们都是**逐颗被发现**的，此前⛔ 有一把尺系统地问过"同一颗非法输入，两具壳交回哪几颗键"。
//
// R305／#197 余三族收口：③ 整行读不懂（非 JSON）那一支进案（`line` 从此有**两形**：对象＝那一枪是
// 合法 JSON，字符串＝喂原文）＋④ 面/档/审批/父目录/超帽五码补样本行（per-case `seed` 先清后种・
// `approve` 预置点头/摇头——与桌面 FacesHost 同默认）＋⑤ 扩展壳 ToolError 支 hint 恒带
// （兜底句主人＝`shared/hintTable.json`，桌面 `gates::hint_for` 同吃那份）。
//
// 两翼＝同一协议的镜像入口：扩展壳 `mcpBridge.ts::handleMcpLine(context, line)` ⇄ 桌面 `mcpserver.rs::handle_line(root, line, host)`。
// 桌面那一翼的形状住 `shared/twoShellFailureFaces.json`，由 cargo `failure_envelopes_pair_across_the_two_shells` **两向**钉住。
// @vitest-environment node
import { auditDay } from '../../extension/src/apiAudit';  // R374：档名日期唯一主人（本地日）
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'path';
import { verdictFor } from '../../shared/apiVerdicts';
import type { AuditLine } from '../../extension/src/apiAudit';

const ROOT = path.resolve(__dirname, '..', '..');
type Stub = typeof import('./vscodeApiStub');

let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

type Row = {
  case: string;
  /** R305 起两形：对象＝那一枪是合法 JSON；字符串＝整行读不懂的那一支（两翼 harness 喂原文）。 */
  line: { id?: unknown; tool?: string; args?: unknown } | string;
  expectCode: string;
  desktopKeys: string[];
  forbid?: string[];
  /** R305：这一案种进工程根的档（两翼 harness 先清上一案的种档再种这一案＝案间⛔ 串味）。 */
  seed?: Array<{ rel: string; text: string }>;
  /** R305：审批预置答案（true＝点头；缺省＝摇头——与桌面 FacesHost 同默认）。 */
  approve?: boolean;
};
const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/twoShellFailureFaces.json'), 'utf8')) as
  { cases: Row[]; diverge: Array<{ case: string; keys: string[]; why: string }> };
const sorted = (a: string[]) => [...a].sort();
const divOf = (name: string) => roster.diverge.find((d) => d.case === name)?.keys ?? [];

describe('① 名册自证（⛔ 量过的形状没抄回去・⛔ 让射程变窄＝尺变聋）', () => {
  it('每案齐三颗・没留待量占位・颗数有下界', () => {
    expect(roster.cases.length, '失败面名册读空＝这把尺⛔ 开火').toBeGreaterThanOrEqual(13);
    for (const c of roster.cases) {
      expect((c.case ?? '').trim(), '有一案没名字＝红了也说不出是哪格').not.toBe('');
      expect(['object', 'string'].includes(typeof c.line), `${c.case}：案里没有那一行请求＝这一格⛔ 打到任何一具壳`).toBe(true);
      expect((c.expectCode ?? '').trim(), `${c.case}：⛔ 说该回哪颗码＝只比键集会放过"同一颗输入两种拒"`).not.toBe('');
      expect(c.desktopKeys.length, `${c.case}：⛔ 记桌面信封键集`).toBeGreaterThanOrEqual(4);
      expect(c.desktopKeys.join(','), `${c.case}：名册里还留着待量占位＝首跑的读数没抄回来`).not.toMatch(/待量/);
      expect(sorted(c.desktopKeys).join(','), `${c.case}：名册那列有重复键＝差集会因顺序而假红`).toBe(Array.from(new Set(c.desktopKeys)).sort().join(','));
      expect(c.desktopKeys, `${c.case}：那列没记 ok／code＝抄的是 result 而⛔ 是信封（这把尺问的是信封）`).toEqual(expect.arrayContaining(['ok', 'code']));
      // R305：per-case 台架状态的形状——种档每颗要有落点有正文，approve 只许 true/缺席（⛔ 写 false 装摇头＝缺省就是摇头）。
      for (const s of c.seed ?? []) {
        expect((s?.rel ?? '').trim(), `${c.case}：种档没给落点＝两翼都种不进`).not.toBe('');
        expect(typeof s?.text, `${c.case}：种档 ${s.rel} 没给正文`).toBe('string');
      }
      expect(['boolean', 'undefined'].includes(typeof c.approve), `${c.case}：approve 只许 true 或缺席（缺省＝摇头）`).toBe(true);
    }
    const dup = roster.cases.map((c) => c.case).filter((v, i, a) => a.indexOf(v) !== i);
    expect(dup, `重名的案＝两格互相顶包：${dup.join('/')}`).toEqual([]);
  });

  it('分岔元数据完整；是否过期由逐案实际差集判定', () => {
    expect(new Set(roster.diverge.map((d) => d.case)).size).toBe(roster.diverge.length);
    for (const d of roster.diverge) {
      expect(new Set(d.keys).size).toBe(d.keys.length);
      const c = roster.cases.find((x) => x.case === d.case);
      expect(c, `diverge 点了名册没有的案：${d.case}`).toBeDefined();
      expect(d.keys.length, `${d.case}：diverge 那行⛔ 点名任何键＝空豁免`).toBeGreaterThan(0);
      expect((d.why ?? '').trim(), `${d.case}：diverge 没带理由`).not.toBe('');
    }
  });
});

describe('② 两翼真打：同一行非法请求，扩展壳交回的信封 ⇔ 名册记的桌面信封', () => {
  const ctx = () => ({
    subscriptions: [] as any[],
    extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
    globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
    extensionMode: 1,
  });

  it('逐案：码相等・信封键集相等（差集只许走 diverge 且带理由）', async () => {
    process.env.VV_MCP = 'off';
    vscode.resetMachine({
      appRoot: 'D:/vv-studio/vscode',
      workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
    });
    vscode.seedText('D:/p/top.v', 'module top; endmodule\n');
    await vscode.workspace.fs.createDirectory(vscode.Uri.file('D:/p/.vv'));
    const ext = await import('../../extension/src/extension');
    const audit = await import('../../extension/src/apiAudit');
    audit.__resetAuditForTest();
    ext.activate(ctx() as never);
    await new Promise((r) => setTimeout(r, 0));
    const { handleMcpLine } = await import('../../extension/src/mcpBridge');
    const traces = new Set<string>();

    // R305：名册里出现过的种档落点并集——每一案开打前先全摘掉（案间⛔ 串味：档闸案种下的
    // api.grants.json 不清，后面每一案都先撞闸③＝全部量成同一颗码，尺当场聋）。
    const seedRels = Array.from(new Set(roster.cases.flatMap((c) => (c.seed ?? []).map((s) => s.rel))));

    const fails: string[] = [];
    let done = 0;
    for (const c of roster.cases) {
      for (const rel of seedRels) await vscode.workspace.fs.delete(vscode.Uri.file(`D:/p/${rel}`), { useTrash: false });
      for (const s of c.seed ?? []) vscode.seedText(`D:/p/${s.rel}`, s.text);
      // 审批预置答案（与桌面 FacesHost 同默认）：approve===true 点头，缺省摇头。
      vscode.state.modalChoice = c.approve === true ? '允许' : undefined;
      let out: any;
      try {
        out = JSON.parse(await handleMcpLine(ctx() as never, typeof c.line === 'string' ? c.line : JSON.stringify(c.line)));
      } catch (e) {
        fails.push(`${c.case}：扩展壳这一行没打成（${(e as Error).message.slice(0, 120)}）＝失败面那一翼⛔ 在场`);
        continue;
      }
      if (out.ok !== false) {
        fails.push(`${c.case}：扩展壳点头了（${JSON.stringify(out).slice(0, 120)}）＝这一案量的不是失败面，先修案再修尺`);
        continue;
      }
      if (out.code !== c.expectCode) {
        fails.push(`${c.case}：码分岔＝期望 ${c.expectCode} 而扩展壳交 ${out.code}（句子：${String(out.message).slice(0, 90)}）`);
      }
      expect(out.id, c.case).toEqual(typeof c.line === 'string' ? null : c.line.id ?? null);
      expect(out.traceId, c.case).toMatch(/^[0-9a-f]{8}$/);
      expect(traces.has(out.traceId), `${c.case}：不同调用复用了追踪号`).toBe(false);
      traces.add(out.traceId);
      expect(typeof out.hint === 'string' && out.hint.trim().length > 0, c.case).toBe(true);
      await audit.auditChannelState(ctx() as never);
      await audit.flushAudit(ctx() as never);
      const auditFile = vscode.Uri.file(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`);
      const raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(auditFile));
      const rows = raw.trim().split('\n').map((s) => JSON.parse(s) as AuditLine);
      const matching = rows.filter((r) => r.traceId === out.traceId);
      expect(matching, `${c.case}：回包号必须对应恰一行审计`).toHaveLength(1);
      expect(matching[0]).toMatchObject({ subject: 'agent', channel: 'mcp', verdict: verdictFor(c.expectCode) });
      for (const secret of c.forbid ?? []) {
        if (raw.includes(secret)) fails.push(`${c.case}：请求原文进入审计`);
        if (JSON.stringify(out).includes(secret)) fails.push(`${c.case}：请求原文进入失败回包`);
      }
      const keys = Object.keys(out);
      const extOnly = keys.filter((k) => !c.desktopKeys.includes(k));
      const deskOnly = c.desktopKeys.filter((k) => !keys.includes(k));
      const stale = divOf(c.case).filter((k) => !extOnly.includes(k) && !deskOnly.includes(k));
      if (stale.length) fails.push(`${c.case}：过期分岔豁免 ${stale.join(',')}`);
      const onlyExt = sorted(extOnly.filter((k) => !divOf(c.case).includes(k)));
      const onlyDesk = sorted(deskOnly.filter((k) => !divOf(c.case).includes(k)));
      if (onlyExt.length || onlyDesk.length) {
        fails.push(`${c.case}｜信封分岔：只在扩展壳 ${onlyExt.join(',')}／只在桌面 ${onlyDesk.join(',')}（扩展壳实交 ${sorted(keys).join(',')} ↔ 名册 ${c.desktopKeys.join(',')}）——要么两边同形，要么进 diverge 并说理由`);
      } else { done += 1; }
    }
    expect(fails, fails.join('\n')).toEqual([]);
    expect(done, `真打并配上对的案数掉到 ${done}＝这把尺八成聋了（名册现读 ${roster.cases.length} 案）`).toBe(roster.cases.length);
  });

  it.each(['executor-unknown', 'executor-known', 'handler-trace'] as const)('%s：错误回包配到本次账且不泄露异常原文', async (mode) => {
    process.env.VV_MCP = 'off';
    vscode.resetMachine({
      appRoot: 'D:/vv-studio/vscode',
      workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
    });
    await vscode.workspace.fs.createDirectory(vscode.Uri.file('D:/p/.vv'));
    const ext = await import('../../extension/src/extension');
    const audit = await import('../../extension/src/apiAudit');
    audit.__resetAuditForTest();
    ext.activate(ctx() as never);
    await new Promise((r) => setTimeout(r, 0));
    const registry = await import('../../extension/src/toolRegistry');
    const { handleMcpLine } = await import('../../extension/src/mcpBridge');
    const tool = mode === 'executor-unknown' ? 'no.such.tool' : 'bindings.get';
    const secret = 'R307_EXECUTOR_PRIVATE';
    const spy = mode === 'handler-trace'
      ? vi.spyOn(registry.getTool(tool)!, 'handler').mockRejectedValue(new registry.ToolError('NOT_FOUND', '[API_NOT_FOUND] test failure', 'feedface'))
      : vi.spyOn(registry, 'executeTool').mockRejectedValue(new Error(secret));
    try {
      const out = JSON.parse(await handleMcpLine(ctx() as never, JSON.stringify({ id: { request: 1 }, tool, args: { content: secret } })));
      expect(out).toMatchObject({ id: { request: 1 }, ok: false, code: mode === 'handler-trace' ? 'NOT_FOUND' : 'HANDLER_ERROR' });
      expect(out.traceId).toMatch(/^[0-9a-f]{8}$/);
      expect(out.traceId).not.toBe('feedface');
      expect(out.hint.trim().length).toBeGreaterThan(0);
      await audit.auditChannelState(ctx() as never);
      await audit.flushAudit(ctx() as never);
      const file = vscode.Uri.file(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`);
      const raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
      const rows = raw.trim().split('\n').map((s) => JSON.parse(s) as AuditLine);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ traceId: out.traceId, tool: mode === 'executor-unknown' ? null : tool, subject: 'agent', channel: 'mcp', verdict: 'error' });
      expect(raw).not.toContain(secret);
      expect(JSON.stringify(out)).not.toContain(secret);
    } finally {
      spy.mockRestore();
      audit.__resetAuditForTest();
    }
  });
});
