// ============================================================================
// 真宿主集成测试（`--extensionTestsPath` 通道，2026-10-17）
// 与 vitest 桩的分工：**这里的 vscode.* 全是真宿主**——真实磁盘/真实 Uri/真实 watcher/
// 真实回收站（useTrash）/真实命令注册。专门钉「桩保真度债」：copy 静默 no-op、dirs 回填、
// Uri.parse 形状之类在桩上测不出的差异。
// 纪律：⛔ modal（HITL/确认弹窗在真机会等人）——产品流（fs.*/bindings.*）走 CALLER_UI（交互豁免）+ 非模态告示；
// 诊断读面（sys.*/res.readProjectFile）R322 起走 CALLER_AGENT（mcp 线＝它们的产品线，ui 面 #195 已裁摘）。
// 结果：逐步写 `VV_REAL_RESULTS`（JSON）——启动器读它当真值，宿主退出码只作参考。
// ============================================================================
import { auditDay } from '../apiAudit';  // R374：档名日期唯一主人（本地日）
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { executeTool, CALLER_UI } from '../toolRegistry';
import { CALLER_AGENT } from '../mcpBridge';
import { registerFilesystemTools } from '../toolsFs';
import { registerDomainTools } from '../toolsDomain';
import { registerShellTools } from '../toolsShell';
import { registerRpcTools } from '../dispatch';
import { flushAudit } from '../apiAudit';

interface StepResult { step: string; ok: boolean; ms: number; error?: string }
const results: StepResult[] = [];
const resultsPath = process.env.VV_REAL_RESULTS || path.join(os.tmpdir(), 'vv-real-results.json');

function flushResults(): void {
  try { fs.writeFileSync(resultsPath, JSON.stringify({ ok: results.every((r) => r.ok), results }, null, 2)); } catch { /* 尽力而为 */ }
}

async function step(name: string, fn: () => Promise<void>): Promise<void> {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ step: name, ok: true, ms: Date.now() - t0 });
  } catch (e) {
    results.push({ step: name, ok: false, ms: Date.now() - t0, error: String(e instanceof Error ? e.message : e) });
    flushResults();
    throw e;
  }
  flushResults();
}

const readJson = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));

export async function run(): Promise<void> {
  try {
    registerFilesystemTools();
    registerDomainTools();
    registerShellTools();   // R250 的 sys.exec——漏登记＝selfCheck 挂账「契约上账而 handler 未收编」（2026-11-07 真机实锤：activate 有这颗、本单抄漏）
    registerRpcTools();     // 与 activate 那条线同一份清单（按 id 幂等：activate 已登记过＝空转）
    const wsUri = vscode.workspace.workspaceFolders?.[0]?.uri;
    assert.ok(wsUri, '真机测试需要工作区（启动器传入临时工程）');
    const root = wsUri.fsPath;
    const jp = (...p: string[]): string => path.join(root, ...p);
    const ctx = {
      subscriptions: [],
      extensionUri: vscode.Uri.file(path.dirname(root)),
      globalStorageUri: vscode.Uri.file(path.join(os.tmpdir(), 'vv-real-globalstorage')),
      extensionMode: vscode.ExtensionMode.Production,
    } as unknown as vscode.ExtensionContext;

  await step('sys.getStatus：真宿主工程根', async () => {
    const st = await executeTool(ctx, CALLER_AGENT, 'sys.getStatus', {}) as any;
    // 35＝批次一 10 + 批次二 14 + 阶段三收编的 RPC 9 + 诊断新 2。这颗数⛔ 靠"存在"，它证明的是
    // **真宿主这一条装载线也登记了 `host.*` 那九颗**（漏登记时这里是 26，而 webview 侧照样能用⇒看不见）。
    assert.ok(st.registeredTools >= 35, `registeredTools=${st.registeredTools}`);
    // 判"工程根是不是我播种的那颗工作区"要拿**那颗路径本身**比（启动器经 `VV_REAL_WORKSPACE` 传进来）。
    // 旧写法 `includes('vv-real-e2e')` 钉的是临时目录的**名字**——目录一改名（R170 把现场从 C: 挪进仓内 `.tmpbuild/`）
    // 这颗就红，而且红得像是产品坏了：**名字形状⛔ 当判据**，R170 真机一跑亲口教的。
    const seeded = String(process.env.VV_REAL_WORKSPACE || '').replace(/\\/g, '/').toLowerCase();
    assert.ok(seeded.length > 0, '启动器没把播种目录交下来（VV_REAL_WORKSPACE 空）');
    assert.equal(st.projectRoot.replace(/\\/g, '/').toLowerCase(), seeded, `工程根≠播种的那颗（宿主说：${st.projectRoot}）`);
  });

  await step('R171 listSources / listDocs：真宿主的清单＝同一套遍历规则（排除集·字节序·中文目录名）', async () => {
    const RPC = { surface: 'rpc', subject: 'ui', interactive: false } as const;
    // 这一格只有真宿主走得到：假盘的名字是**我拼的**，而这里的名字是 VS Code 的 fs  provider 从 NTFS 交回来的
    // （大小写、`/` 分隔、中文段都归它决定）。旧形状把这套判断交给 findFiles ⇒ 排除集/顺序都由宿主裁。
    const src = (await executeTool(ctx, RPC, 'host.listSources', {}) as any).sources as string[];
    const docs = (await executeTool(ctx, RPC, 'host.listDocs', {}) as any).docs as string[];
    // R172：两颗键必须在真宿主的回包在场（首页那两句"共几份/只读出几份"读的就是它们；缺键＝页面上那句永远不响）。
    const srcEnv = await executeTool(ctx, RPC, 'host.listSources', {}) as any;
    const docEnv = await executeTool(ctx, RPC, 'host.listDocs', {}) as any;
    for (const [name, env, list] of [['listSources', srcEnv, src], ['listDocs', docEnv, docs]] as const) {
      assert.equal(typeof env.total, 'number', `${name} 没交 total＝首页说不出工程里有几颗`);
      assert.equal(typeof env.truncated, 'boolean', `${name} 没交 truncated＝帽咬了而屏幕上看不出来`);
      assert.ok(env.total >= list.length, `${name} 的 total(${env.total}) 比列表(${list.length}) 还短＝那颗数是编的`);
      assert.equal(env.truncated, false, `${name}：播种这一棵小工程不该撞帽（撞了＝这颗臂的口径要跟着改）`);
    }
    assert.deepEqual(src, ['top.v', '部件/alu.v'], `源码清单不对（dist/ 那颗产物又混进来了？${JSON.stringify(src)}）`);
    assert.ok(docs.includes('parts/counter.djs') && docs.includes('子目录/echo.djs'), `文档清单缺颗：${JSON.stringify(docs)}`);
    assert.ok(!docs.some((d) => d.includes('node_modules/')), `依赖树里的 .djs 被当部件列出来：${JSON.stringify(docs)}`);
    assert.ok(docs.every((d) => d.endsWith('.djs')), `文档清单混进非 .djs：${JSON.stringify(docs)}`);
    assert.ok(!src.some((s) => s.includes('\\')), `清单里出现反斜杠（真宿主的 fs 交回的是 OS 分隔符）：${JSON.stringify(src)}`);
  });

  await step('host.getAllBindings：RPC 那颗在真宿主也走 executeTool（含幽灵 method 进账＋traceId 对得上）', async () => {
    const RPC = { surface: 'rpc', subject: 'ui', interactive: false } as const;
    const out = await executeTool(ctx, RPC, 'host.getAllBindings', {}) as any;
    assert.equal(typeof out, 'object', `回的不是绑定表：${JSON.stringify(out)}`);
    let caught: any = null;
    try { await executeTool(ctx, RPC, 'host.noSuchTool', {}); } catch (e) { caught = e; }
    assert.ok(caught && /\[API_NOT_REGISTERED\]/.test(String(caught.message)), `幽灵 method 的拒单形状不对：${caught && caught.message}`);
    assert.ok(/^[0-9a-f]{8}$/.test(String(caught.traceId)), `调用方手里那串形状不对：${caught.traceId}`);
    await new Promise((r) => setTimeout(r, 30));          // 审计是 fire-and-forget：等它进缓冲再催落盘
    await flushAudit(ctx);
    const day = auditDay();
    const raw = fs.readFileSync(path.join(root, '.vv', 'audit', `trace-${day}.jsonl`), 'utf8');
    assert.ok(raw.includes(caught.traceId), `账上找不到调用方那串 ${caught.traceId}＝号在落账侧现算，两界永远对不上`);
    assert.ok(raw.includes('"verdict":"not-registered"'), '幽灵 method 那行⛔ 进账＝§9.5「每次调用必进账，含被拒」破了');
  });

  await step('sys.listTools：discoverTools 权威 schema', async () => {
    const out = await executeTool(ctx, CALLER_AGENT, 'sys.listTools', {}) as any;
    const mv = out.tools.find((t: any) => t.id === 'fs.move');
    assert.deepEqual(mv.schema.required, ['src', 'destDir']);
    assert.equal(mv.perm, 'file-write');
  });

  await step('sys.selfCheck + sys.describeTool：给 agent 的 D1/D2 两档在真宿主也答得出话', async () => {
    const out = await executeTool(ctx, CALLER_AGENT, 'sys.selfCheck', {
      probe: { tool: 'fs.rename', args: {} },
    }) as any;
    assert.equal(out.verdict, 'ready', `自检说：${JSON.stringify(out.findings)}`);
    assert.deepEqual(out.drift.registeredOffContract, [], 'registry 里有 handler 而契约没上账＝契约在说谎');
    assert.equal(out.audit.ready, true, '真宿主这份工程已开户，审计通道该说 ready');
    // 这颗与 vitest 那半颗同问一件事（`extensionHost.test.ts` 的 `expect(s.drift.pendingHandlers).toEqual([])`）：
    // 批次六收尾后契约挂账已全落地＝**0 颗是状态**，而这里一直留着"≥3 颗挂账"那句旧话（R170 真机一跑才响出来：
    // 同一颗问题在两档证人上给了相反答案＝测试自己分岔，⛔ 产品回归）。留着这颗＝新挂账一冒头就红一次，要人签字。
    assert.deepEqual(out.drift.pendingHandlers, [], `挂账（契约上账而 handler 未收编）又长出颗数：${out.drift.pendingHandlers.join(', ')}`);
    assert.deepEqual(out.probe.missingArgs, ['uri', 'newName'], '预演必须按同一把 schema.required 尺说缺哪颗实参');
    assert.equal(out.probe.verdict, 'blocked');
    const d = await executeTool(ctx, CALLER_AGENT, 'sys.describeTool', {
      tool: 'host.importLegacyData', surface: 'rpc',
    }) as any;
    // ⚠ 问的是"画布那条线（rpc）能不能打这颗"，所以调用方自己仍用 ui 档——sys.* 刻意⛔ 挂 rpc 面
    //（dispatch 只认 `host.` 那九颗，加了也到不了）。这一格同时验 `asked` 那颗实参真的被用上。
    assert.equal(d.asked.surface, 'rpc');
    assert.equal(d.asked.surfaceFallback, false);
    // 卡的标题是**本地化**的（跟着真宿主的 `vscode.env.language` 走；这台机器量到的是 en："One-time legacy data migration"）
    // ⇒ ⛔ 钉某一种语言的字面串（那是把环境问题报成产品坏）。要钉的是"交回的是不是这颗卡的标题"：两种已知形都认。
    // ⚠ 这颗与上一颗 `pendingHandlers` 是同一格教训：那颗红挡着，这一格从来没被真宿主跑到过（一颗红会藏下一颗红）。
    assert.ok(['旧档一次性搬运', 'One-time legacy data migration'].includes(String(d.card.title)),
      `卡标题不是这颗的两种已知形（换错卡或换了语言都不知道）：${String(d.card.title)}`);
    assert.equal(d.gates.requiresApproval, true, '这颗契约上写着要审批，D1 得说出来');
    assert.equal(d.gates.needsApproval, true, 'rpc 调用方非交互＝执行器要出 HITL 弹窗');
    assert.equal(d.gates.verdict, 'ready', `预演说：${JSON.stringify(d.gates.blockers)}`);
    assert.ok(Array.isArray(d.recent), 'D1 得带上这颗工具最近的账');
  });

  await step('fs.createFile：真磁盘落盘 + 内容逐字', async () => {
    const r = await executeTool(ctx, CALLER_UI, 'fs.createFile', { name: 'adder.djs', kind: 'sandbox' }) as any;
    assert.ok(fs.existsSync(r.uri), `真盘缺文件: ${r.uri}`);
    assert.equal(fs.readFileSync(r.uri, 'utf8'), '{"cells":[]}');
  });

  await step('fs.move：真搬家 + G1 绑定随迁（真盘 json 断言）', async () => {
    const r = await executeTool(ctx, CALLER_UI, 'fs.move', { src: jp('fsm.djs'), destDir: jp('gates') }) as any;
    assert.ok(!fs.existsSync(jp('fsm.djs')), '旧位置应已空');
    assert.ok(fs.existsSync(r.uri), '新位置应有文件');
    const meta = readJson(jp('.verilogviz.json'));
    assert.equal(meta.bindings.fsm, 'gates/fsm.djs');
  });

  await step('fs.rename：真改名 + circuits 根表随迁', async () => {
    const r = await executeTool(ctx, CALLER_UI, 'fs.rename', { uri: jp('parts/counter.djs'), newName: 'counter2.djs' }) as any;
    assert.ok(r.ok);
    assert.ok(fs.existsSync(jp('parts/counter2.djs')));
    assert.ok(!fs.existsSync(jp('parts/counter.djs')));
    const meta = readJson(jp('.verilogviz.json'));
    assert.deepEqual(meta.circuits, ['parts/counter2.djs']);
  });

  await step('fs.move：自环拒（真宿主错误链）', async () => {
    // 钉**机读码＋那颗工具名**（R165/R168 的对外契约），⛔ 钉中文措辞。
    // E20（2026-11-07 在场与形态判，006becf）闸序：destDir 不在盘 **先于** 自环判——
    //   旧现场（gates/sub 没种）从此先响 NOT_FOUND 指路建夹；先补这一腿，再测自环。
    await assert.rejects(
      executeTool(ctx, CALLER_UI, 'fs.move', { src: jp('gates'), destDir: jp('gates/sub') }),
      /API_NOT_FOUND\] fs\.move 没移/,
    );
    fs.mkdirSync(jp('gates/sub'), { recursive: true });   // 把 destDir 补在盘上——下一枪才轮到自环判
    await assert.rejects(
      executeTool(ctx, CALLER_UI, 'fs.move', { src: jp('gates'), destDir: jp('gates/sub') }),
      // ⛔ 用 `^` 锚：`assert.rejects` 拿正则比的是 `String(error)`，那串带 `Error: ` 前缀。
      /API_BAD_REQUEST\] fs\.move 没执行/,
    );
    assert.ok(fs.existsSync(jp('gates/fsm.djs')), '自环拒后目录原样');
    fs.rmdirSync(jp('gates/sub'));   // 现场还原（后序步骤不读这颗，但下一跑的工作区是新种——⛔ 留账）
  });

  await step('fs.delete：真删除（回收站通道）+ 绑定随清', async () => {
    await executeTool(ctx, CALLER_UI, 'fs.delete', { uri: jp('main.djs') });
    assert.ok(!fs.existsSync(jp('main.djs')));
    const meta = readJson(jp('.verilogviz.json'));
    assert.equal(meta.bindings.main, undefined);
  });

  await step('res.readProjectFile：真读 + 穿越拒', async () => {
    const r = await executeTool(ctx, CALLER_AGENT, 'res.readProjectFile', { path: 'gates/fsm.djs' }) as any;
    assert.ok(r.content.includes('cells'));
    await assert.rejects(executeTool(ctx, CALLER_AGENT, 'res.readProjectFile', { path: '../escape.v' }));
  });

  await step('bindings.set：真写目录层 json（同目录裸名）', async () => {
    await executeTool(ctx, CALLER_UI, 'bindings.set', { dir: 'gates', celltype: 'half', part: 'gates/fsm.djs' });
    const meta = readJson(jp('gates/.verilogviz.json'));
    assert.equal(meta.bindings.half, 'fsm.djs');
  });

  await step('fs.copyPath + sys.readAudit：真审计账本（写侧↔读侧同口径）', async () => {
    await executeTool(ctx, CALLER_UI, 'fs.copyPath', { uri: jp('gates/fsm.djs') });
    await flushAudit(ctx);
    const log = await executeTool(ctx, CALLER_AGENT, 'sys.readAudit', {}) as any;
    assert.equal(log.exists, true, '审计 jsonl 应真落盘');
    assert.ok(log.lines.some((l: any) => l.tool === 'fs.copyPath' && l.verdict === 'auto'));
  });

  await step('闸①-b BAD_ARGS：真宿主缺参拒', async () => {
    await assert.rejects(executeTool(ctx, CALLER_UI, 'fs.copyPath', {}), /\[API_BAD_ARGS\]/);
  });
  } finally {
    // 完成哨兵：启动器轮询它收结果（真机宿主可能不自退——fork 的 agent host 占着句柄）
    flushResults();
    try { fs.writeFileSync(resultsPath + '.done', new Date().toISOString()); } catch { /* 尽力而为 */ }
  }
}