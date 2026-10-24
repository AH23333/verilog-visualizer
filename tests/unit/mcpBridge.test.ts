// MCP 活编辑器桥·协议台架（批次三 A 案）：handleMcpLine 纯函数直调（闸行为）＋
// 管道名算法双源锁（mcpBridge.ts ↔ mcp/mcp-server.cjs 逐字对齐——两边各算各的，漂一字符＝桥永远连不上，
// 所以读源码文本比函数，⛔ 运行期互 require）。管道真往返归真宿主 harness（net 真模块）。
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

const ROOT = path.resolve(__dirname, '..', '..');
type Stub = typeof import('./vscodeApiStub');
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';

let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  (await import('../../extension/src/toolsFs')).registerFilesystemTools();
  (await import('../../extension/src/toolsDomain')).registerDomainTools();
  (await import('../../extension/src/dispatch')).registerRpcTools();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: 1,
});

/** 打一行协议进 handleMcpLine，拿回解析后的回包对象 */
async function line(req: unknown): Promise<any> {
  const { handleMcpLine } = await import('../../extension/src/mcpBridge');
  return JSON.parse(await handleMcpLine(ctx() as any, typeof req === 'string' ? req : JSON.stringify(req)));
}

describe('MCP 桥·管道名算法双源锁', () => {
  // 只比函数体（TS 侧签名带类型注解，CJS 侧没有——签名逐字比＝必红；算法全在体内）。
  const grab = (src: string): string => {
    const m = /const norm =[\s\S]*?vv-mcp-\$\{h\}\.sock`\);/.exec(src);
    expect(m, 'pipeNameFor 算法体必须找得到（⛔ 正则失配造成的空对空恒绿）').toBeTruthy();
    return m![0].replace(/\s+/g, ' ').trim();
  };
  it('服务端与桥脚本的算法逐字同文（归一空白后相等）', () => {
    expect(grab(fs.readFileSync(path.join(ROOT, 'extension/src/mcpBridge.ts'), 'utf8')))
      .toBe(grab(fs.readFileSync(path.join(ROOT, 'mcp/mcp-server.cjs'), 'utf8')));
  });
  it('形状与归一：大小写/正反斜杠/尾斜杠同根同管；win 走 \\\\.\\pipe', async () => {
    const { pipeNameFor } = await import('../../extension/src/mcpBridge');
    expect(pipeNameFor('D:\\p')).toBe(pipeNameFor('d:/p/'));
    expect(pipeNameFor('D:/p')).not.toBe(pipeNameFor('D:/pp'));
    expect(pipeNameFor('D:/p')).toMatch(process.platform === 'win32'
      ? /^\\\\\.\\pipe\\vv-mcp-[0-9a-f]{12}$/ : /vv-mcp-[0-9a-f]{12}\.sock$/);
  });
});

describe('MCP 桥·镜像件（正本一颗，extension/mcp 是构建产物）', () => {
  const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const sha256 = (p: string) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  const MASTER = path.join(ROOT, 'mcp/mcp-server.cjs');
  const MIRROR = path.join(ROOT, 'extension/mcp/mcp-server.cjs');

  // R167h 的归责更正：这里**不是**"两份逐字相同的副本各吃一颗"——镜像由 sync-mcp.js 生成且在 .gitignore 里，
  // 真缺陷＝旧版只有 `ext:package` 才同步，而 `pnpm app:vscode`/`ext:build`（开发态 F5 走的那条）⛔ 跑：
  // 改了正本、开发态 agent 起的还是上一版那颗桥（沙盒产物树没随 build 更新那一族）。
  it('镜像在场就必须与正本逐字节相等（⛔ 只比大小——漂一个字符没人知道）', () => {
    expect(fs.existsSync(MASTER), '正本 mcp/mcp-server.cjs 不在场').toBe(true);
    if (!fs.existsSync(MIRROR)) return;               // 全新克隆没构建过＝没有镜像，合法（生成物⛔ 入库）
    expect(sha256(MIRROR), 'extension/mcp 那份与正本不同：要么手改了镜像，要么构建没同步').toBe(sha256(MASTER));
  });
  it('同步步一颗主人，两条入口都跑它（esbuild 构建 / sync-webview 打包）', () => {
    expect(read('extension/esbuild.js'), '扩展构建没同步桥镜像＝开发态起旧桥').toContain("require('./sync-mcp').syncMcp()");
    expect(read('extension/sync-webview.js')).toContain("require('./sync-mcp')");
    // 禁项：inline 抄件回来＝第二份同步算法（它自己就是那颗漂移源）
    expect(read('extension/sync-webview.js'), 'sync-webview 里⛔ 再自己拷桥').not.toContain('mcpSrc');
    expect(read('.gitignore'), '镜像必须登记为生成物，否则它看着像源码').toContain('extension/mcp/');
  });
  it('两壳各自的取桥路径仍指到那颗生成物/正本（消费点改名要当场红）', () => {
    expect(read('extension/src/agentRuntime.ts')).toContain(`path.join(opts.extensionPath, 'mcp', 'mcp-server.cjs')`);
    expect(read('src-tauri/src/agent.rs')).toMatch(/join\("mcp"\)\.join\("mcp-server\.cjs"\)/);
  });
  // R208／#121：桥脚本吃契约旋钮。桥本体在真宿主进程里跑（vitest 打不进 stdio 往返），所以这里钉**接线**：
  // 记账源＝sys.listTools 的行（⛔ 第二份工具表）、消费点＝tools/call 的超时与并发帽、手抄字面量只剩回落位。
  it('R208／#121：超时/并发帽的源＝契约旋钮（fetchToolMeta 记账、tools/call 消费、字面量只剩回落）', () => {
    const src = read('mcp/mcp-server.cjs');
    expect(src).toContain('knobMap = new Map(tools.map((t) => [t.id, {');
    expect(src).toMatch(/knob\.timeoutMs \|\| \(approvalSet/);
    expect(src).toMatch(/await acquireSlot\(name\);\s*try \{\s*const r = await callPipe/);
    expect(src).toMatch(/finally \{ releaseSlot\(name\); \}/);
    expect(src).toContain('maxConcurrent');
  });
});

describe('MCP 桥·协议与闸行为（caller 固化 mcp/agent/非交互）', () => {
  it('只读工具放行：bindings.get 回 ok+result', async () => {
    vscode.seedText('D:/p/.verilogviz.json', JSON.stringify({ circuits: [], bindings: { 'top.v::adder': 'adder.v' } }));
    const r = await line({ id: 1, tool: 'bindings.get', args: { doc: 'top.v' } });
    expect(r.ok).toBe(true);
    expect(r.result.bindings['top.v::adder']).toBe('adder.v');
    expect(r.id).toBe(1);
  });
  it('写工具在 mcp 面**执行**（2026-10-19 拍板写面放开；闸②开放后走全闸链，执行单同样带调用号）', async () => {
    const r = await line({ id: 2, tool: 'bindings.set', args: { celltype: 'adder', part: 'adder.v' } });
    expect(r.ok).toBe(true);
    // 成功回包不带 traceId（traceId 在审计账上，错误回包才带）——写了要看得见：回读绑定表
    const g = await line({ id: 21, tool: 'bindings.get', args: { doc: 'top.v' } });
    expect(g.ok).toBe(true);
    expect(JSON.stringify(g.result)).toContain('adder.v');
  });
  it('fs.delete（HITL）在 mcp 面：面闸开放后审批闸生效——非交互调用＝NOT_APPROVED', async () => {
    const r = await line({ id: 3, tool: 'fs.delete', args: { uri: 'D:/p/x.v' } });
    expect(r.code).toBe('NOT_APPROVED');
  });
  it('未登记工具＝NOT_REGISTERED（registry∧契约双查）', async () => {
    const r = await line({ id: 4, tool: 'nope.such', args: {} });
    expect(r.code).toBe('NOT_REGISTERED');
  });
  it('缺必填＝BAD_ARGS（实参形状当场点名列）', async () => {
    const r = await line({ id: 5, tool: 'bindings.audit', args: {} });
    expect(r.code).toBe('BAD_ARGS');
    expect(r.message).toContain('doc');
  });
  it('实参类型不合＝BAD_ARGS（#135：在场≠合法，类型对不上当场点名——预演与执行闸同尺）', async () => {
    const r = await line({ id: 22, tool: 'bindings.audit', args: { doc: 42 } });
    expect(r.code).toBe('BAD_ARGS');
    expect(r.message).toContain('实参类型不合：doc');
  });
  it('烂行＝BAD_REQUEST（⛔ 抛穿连接）', async () => {
    expect((await line('not json at all')).code).toBe('BAD_REQUEST');
    expect((await line({ id: 6, args: {} })).code).toBe('BAD_REQUEST');   // 缺 tool
  });
  it('sys.getStatus：mcp 总开关在账（开闸的事实源＝契约）', async () => {
    const r = await line({ id: 7, tool: 'sys.getStatus', args: {} });
    expect(r.ok).toBe(true);
    expect(r.result.surfacesGlobal.mcp).toBe(true);
    expect(r.result.projectRoot).toBe('D:/p');
  });
});
