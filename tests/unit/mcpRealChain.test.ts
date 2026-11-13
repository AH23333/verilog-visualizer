// @vitest-environment node
// 端到端真链门禁：真 stdio JSON-RPC(tools/call) → 真 mcp/mcp-server.cjs 子进程
//   → 真命名管道/POSIX socket → 真 handleMcpLine dispatch → 回包回到 stdio。
// 与邻居两格互补、把断掉的那一段接上：
//   · mcpServerPipe.test.ts：真桥子进程 + 假下游，但假下游**写死回包**；
//   · mcpBridge.test.ts：直调 handleMcpLine 跑真 dispatch，但**不经**真桥/真 stdio/真管道。
//   ⇒ 本格把三样一起串起来：下游⛔ 写死任何回包，每一发 {id,tool,args} 都过真 executeTool
//     （真闸/真 HITL 审批/真内存盘落盘），回包按 id 回到 stdio。
// ⚠ 文件边界：本任务只新建本文件；产品代码与其它测试一行不动。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');
const SERVER = path.join(ROOT, 'mcp', 'mcp-server.cjs');
// 管名算法照 pipeNameFor 的形状（win 走 \\.\pipe\，POSIX 落 tmp 的 .sock）。
// 显式给唯一名（pid + 随机），⛔ 按工程根推导、⛔ 撞真编辑器那根管；--pipe 优先于桥按 --project 的推导。
const UNIQUE = `vv-realchain-${process.pid}-${Math.random().toString(36).slice(2)}`;
const PIPE = process.platform === 'win32'
  ? `\\\\.\\pipe\\${UNIQUE}`
  : path.join(os.tmpdir(), `${UNIQUE}.sock`);

type Stub = typeof import('./vscodeApiStub');
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';

let vscode: Stub;
// 形参须与 `mcpBridge.handleMcpLine(context: vscode.ExtensionContext, ...)` 同型——
// 写成 `unknown` 会因参数逆变被根 tsc 拒（台架的 ctx() 已 `as never` 转过）。
let handleMcpLine: (context: import('vscode').ExtensionContext, line: string) => Promise<string>;

// 照抄 mcpBridge.test.ts 的环境装配：resetModules + resetMachine + 注册真工具 + vscode alias stub。
// 额外把 handleMcpLine 存成同一实例引用——整条链下游的每一发都用它，⛔ 每次回调再 import。
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  (await import('../../extension/src/toolsFs')).registerFilesystemTools();
  (await import('../../extension/src/toolsDomain')).registerDomainTools();
  (await import('../../extension/src/dispatch')).registerRpcTools();
  ({ handleMcpLine } = await import('../../extension/src/mcpBridge'));
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: 1,
} as never);   // 台架上下文只喂四颗字段；与 auditMacChain/mcpBridge 同款转法（形参要 ExtensionContext）

/** 内存盘里按文件名找那份（stub key 形 /d:/p/xxx.v，只折盘符大小写）——按尾段匹配，避开精确 key 算法。 */
function findDiskFile(name: string): Uint8Array | undefined {
  for (const [k, v] of vscode.state.files) if (k.endsWith('/' + name)) return v;
  return undefined;
}

// ---- 清理账（afterEach：kill 子进程 / destroy socket / close server / 删 POSIX socket 文件 / 删临时目录）----
const children: ChildProcess[] = [];
const servers: net.Server[] = [];
const sockets: net.Socket[] = [];
const tmpDirs: string[] = [];
afterEach(() => {
  for (const c of children.splice(0)) c.kill();
  for (const s of sockets.splice(0)) s.destroy();
  for (const s of servers.splice(0)) s.close();
  if (process.platform !== 'win32') { try { fs.unlinkSync(PIPE); } catch { /* 已没了＝正常 */ } }
  for (const d of tmpDirs.splice(0)) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* 尽力 */ } }
});

interface Chain {
  /** 发一发真 stdio tools/call，按 id 收回 MCP 回包（零固定 sleep，事件驱动）。 */
  callTool: (tool: string, args: Record<string, unknown>) => Promise<any>;
  /** 假下游每次真 dispatch 产出的下游信封（{id,ok,result|code,...}），按到达序记录，供逐字断言 ok/code/形状。 */
  envelopes: Array<{ tool: string; env: any }>;
}

/** 起假下游 + 真桥子进程，交回 stdio 发枪口与下游信封账。 */
async function startChain(): Promise<Chain> {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-realchain-proj-'));
  tmpDirs.push(project);
  const envelopes: Array<{ tool: string; env: any }> = [];

  // 假下游：不写死回包——每一发 {id,tool,args} 都过真 handleMcpLine dispatch，
  // 把它返回的那一行 + '\n' 写回 socket（桥侧 callPipe 按 0x0a 收）。一连接一枪。
  const server = net.createServer((sock) => {
    sockets.push(sock);
    let buf = Buffer.alloc(0);
    let handled = false;
    sock.on('error', () => { /* 桥收包后 destroy＝这边必然 ECONNRESET，⛔ 当故障掀翻 worker */ });
    sock.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);                 // 按字节攒到 0x0a 才解码（⛔ 每块各 toString）
      const nl = buf.indexOf(0x0a);
      if (nl < 0 || handled) return;
      handled = true;
      const line = buf.subarray(0, nl).toString('utf8');
      let req: { id: unknown; tool: string; args: Record<string, unknown> };
      try { req = JSON.parse(line); } catch { sock.destroy(); return; }
      void handleMcpLine(ctx(), JSON.stringify({ id: req.id, tool: req.tool, args: req.args }))
        .then((out) => {
          envelopes.push({ tool: req.tool, env: JSON.parse(out) });
          sock.write(out + '\n');                    // 真 dispatch 的回包，⛔ 写死
        })
        .catch(() => sock.destroy());
    });
  });
  servers.push(server);

  // 消除竞态：server.listen 回调里才 spawn 桥。--pipe 显式给唯一管名；--project 只做 CLI 必填/日志
  // （与下游 ctx 的工程根 D:/p 解耦——桥的 project ⛔ 决定管名，故 ⛔ 按根推导、⛔ 碰真编辑器）。
  const child = await new Promise<ChildProcess>((resolve, reject) => {
    server.once('error', reject);
    server.listen(PIPE, () => {
      const c = spawn(process.execPath, [SERVER, '--project', project, '--pipe', PIPE],
        { stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(c);
      resolve(c);
    });
  });

  // stdio 侧：按 0x0a 攒字节分帧；按 id 收 JSON-RPC 回包。零固定 sleep，全事件驱动。
  let stdoutBuf = Buffer.alloc(0);
  const pending = new Map<number, { resolve: (m: any) => void; reject: (e: Error) => void }>();
  child.stdout!.on('data', (chunk: Buffer) => {
    stdoutBuf = Buffer.concat([stdoutBuf, chunk]);
    for (;;) {
      const nl = stdoutBuf.indexOf(0x0a);
      if (nl < 0) break;
      const line = stdoutBuf.subarray(0, nl).toString('utf8').trim();
      stdoutBuf = stdoutBuf.subarray(nl + 1);
      if (!line) continue;
      let msg: any;
      try { msg = JSON.parse(line); } catch { continue; }
      const slot = msg && typeof msg.id === 'number' ? pending.get(msg.id) : undefined;
      if (slot) { pending.delete(msg.id); slot.resolve(msg); }
    }
  });
  child.stderr!.on('data', () => { /* 人读日志，吞掉防 buffer 满 */ });
  // 桥提前退出＝在途枪立刻有下落（事件驱动，⛔ 固定 sleep 空等）。
  child.on('exit', (code) => {
    for (const [, slot] of pending) slot.reject(new Error(`桥提前退出（code=${code}），在途枪无回包`));
    pending.clear();
  });

  let nextId = 1;
  const callTool = (tool: string, args: Record<string, unknown>): Promise<any> =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      child.stdin!.write(JSON.stringify({
        jsonrpc: '2.0', id, method: 'tools/call', params: { name: tool, arguments: args },
      }) + '\n');
    });

  return { callTool, envelopes };
}

describe('MCP 端到端真链（真 stdio → 真桥子进程 → 真管道 → 真 handleMcpLine → 回 stdio）', () => {
  it('三枪：读枪真回包 / 写枪审批拒绝（NOT_APPROVED＋零落盘）/ 写枪放行对照（落进内存盘）', async () => {
    const chain = await startChain();

    // ---- 枪① 读枪 sys.ping：真 dispatch → {alive,activation,bridge} → 桥折成 MCP result 回到 stdio ----
    // 选用 sys.ping（契约 surfaces 含 mcp、perm=read、零审批、零实参），是链上最稳的一枪。
    const ping = await chain.callTool('sys.ping', {});
    const pingResult = ping.result as { content: { type: string; text: string }[]; isError?: boolean };
    expect(ping.id).toBe(1);
    expect(pingResult.isError, `读枪不该是被拒回包：${JSON.stringify(ping)}`).toBeUndefined();
    const pingBody = JSON.parse(pingResult.content[0].text);
    expect(pingBody.alive, 'sys.ping 关键键 alive 不在＝下游没真 dispatch').toBe(true);
    expect(pingBody, 'sys.ping 形状还要有 activation/bridge 两颗键').toHaveProperty('activation');
    expect(pingBody).toHaveProperty('bridge');
    const pingEnv = chain.envelopes.filter((e) => e.tool === 'sys.ping').pop();
    expect(pingEnv?.env.ok, '下游信封须 ok:true（mcpBridge.test.ts 同款断言）').toBe(true);

    // ---- 枪② 写枪·审批拒绝臂：modalChoice=undefined（无人点）→ NOT_APPROVED，且目标文件零落盘 ----
    // 错误码/信封形状照 mcpBridge.test.ts E2/E4：无人点头＝ok:false + code 'NOT_APPROVED'。
    vscode.state.modalChoice = undefined;
    const denyName = 'chain-deny.v';
    const deny = await chain.callTool('fs.writeTextFile', { uri: denyName, content: 'module chain_deny; endmodule\n' });
    const denyResult = deny.result as { content: { text: string }[]; isError?: boolean };
    expect(deny.id).toBe(2);
    expect(denyResult.isError, '审批拒单在 MCP 层须 isError:true').toBe(true);
    expect(denyResult.content[0].text, '拒单文案要把 NOT_APPROVED 送到 agent 手里').toContain('NOT_APPROVED');
    const denyEnv = chain.envelopes.filter((e) => e.tool === 'fs.writeTextFile').pop();
    expect(denyEnv?.env.ok, '下游信封 ok:false').toBe(false);
    expect(denyEnv?.env.code, '无人点头按 NOT_APPROVED 结算').toBe('NOT_APPROVED');
    expect(findDiskFile(denyName), `审批被拒后 ${denyName} 竟落进内存盘＝fail-closed 破`).toBeUndefined();

    // ---- 枪③ 写枪·放行对照臂：合法 modalChoice='允许' → ok:true，且正文确实落进内存盘 ----
    // '允许'＝toolRegistry.ts 静态审批卡里 t('允许') 的合法值（mcpBridge.test.ts E1/E4 同款）。
    vscode.state.modalChoice = '允许';
    const allowName = 'chain-allow.v';
    const allowContent = 'module chain_allow; endmodule\n';
    const allow = await chain.callTool('fs.writeTextFile', { uri: allowName, content: allowContent });
    const allowResult = allow.result as { content: { text: string }[]; isError?: boolean };
    expect(allow.id).toBe(3);
    expect(allowResult.isError, `放行臂不该被拒：${JSON.stringify(allow)}`).toBeUndefined();
    const allowEnv = chain.envelopes.filter((e) => e.tool === 'fs.writeTextFile').pop();
    expect(allowEnv?.env.ok, '放行臂下游信封 ok:true').toBe(true);
    const onDisk = findDiskFile(allowName);
    expect(onDisk, `放行后 ${allowName} 没落进内存盘`).toBeDefined();
    expect(new TextDecoder().decode(onDisk), '落盘正文要与实参逐字相同').toBe(allowContent);
  }, 30000);
});
