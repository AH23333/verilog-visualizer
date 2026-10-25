// MCP 活编辑器桥·协议台架（批次三 A 案）：handleMcpLine 纯函数直调（闸行为）＋
// 管道名算法双源锁（mcpBridge.ts ↔ mcp/mcp-server.cjs 逐字对齐——两边各算各的，漂一字符＝桥永远连不上，
// 所以读源码文本比函数，⛔ 运行期互 require）。管道真往返归真宿主 harness（net 真模块）。
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import * as os from 'node:os';
import * as net from 'node:net';
import { createRequire } from 'node:module';
import { spawnSync, spawn } from 'node:child_process';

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
    // ⚠ R227 改这一颗的判据形状（⛔ 放宽，按同一维加严）：旧串 `knob.timeoutMs || (approvalSet…)` 已被
    // `Math.max(knob.timeoutMs || 0, APPROVAL_WINDOW_MS)` 取代——要人点头的那颗，等人的时间⛔ 被契约的
    // `timeoutMs` 剪短（那一维由 cargo `approval_window_precedes_the_agent_wait` 双向钉 540s < 那颗窗口）。
    // 两条都在场才叫"源＝契约旋钮"：非审批工具仍直接吃 `timeoutMs`，审批工具取 max。
    expect(src).toMatch(/Math\.max\(knob\.timeoutMs \|\| 0, APPROVAL_WINDOW_MS\)/);
    expect(src).toMatch(/:\s*\(knob\.timeoutMs \|\| 30000\)/);
    expect(src).toMatch(/await acquireSlot\(name\);\s*try \{\s*const r = await callPipe/);
    expect(src).toMatch(/finally \{ releaseSlot\(name\); \}/);
    expect(src).toContain('maxConcurrent');
  });

  // R227：那颗桥是**发进包里的可执行文件**（`tauri.conf.json` 的 bundle.resources／`agent.rs` 与
  // `agentRuntime.ts` 两处 spawn），而全仓⛔ 一颗尺校验过它的语法——R208／#121 把 `acquireSlot`／
  // `releaseSlot` 插在 `fetchToolMeta` 的原尾之前、留下悬空的两行（`return toolCache;` `}`），
  // 于是 `node --check` 在 HEAD 上就报 `Unexpected token '}'`：两壳的 agent MCP 桥当场起不来，
  // 而上面的接线闸读的是源码文本，照绿。⇒ 语法这一维必须有自己的臂（名册 734／856 的补半：
  // 搬代码同批搬针，可**结构**坏了要有一把尺认得"这档还开不开得了"）。
  it('R227：正本与镜像都过 `node --check`（⛔ 只读文本＝看不见悬空的那两行；R208 的语法坏一路发到 HEAD）', () => {
    const check = (p: string) => {
      const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8', timeout: 15000 });
      return { code: r.status, msg: `${r.stderr || ''}${r.stdout || ''}`.slice(0, 400) };
    };
    const m = check(MASTER);
    expect(m.code, `正本桥⛔ 解析：${m.msg}`).toBe(0);
    if (fs.existsSync(MIRROR)) {
      const s = check(MIRROR);
      expect(s.code, `镜像桥⛔ 解析（与正本同字节＝同一颗坏）：${s.msg}`).toBe(0);
    }
  });
  // 比 --check 更往下一层：真起那颗进程，问它三件事。回包形状／活服务不在场时那句诚实报错，
  // 以前只有文本锚（名册 490/492 那一维：⛔ 等一把就转储＝静默假红 ⇒ 有界 spawnSync 超时＋逐行判）。
  it('R227：真进程答 initialize／ping，且基座不在场时 tools/list 明说"连不上"（⛔ 空转、⛔ 静默空清单）', () => {
    const project = path.resolve(os.tmpdir(), 'vv-r227-bridge-smoke-not-open');
    const req = [
      { jsonrpc: '2.0', id: 1, method: 'initialize' },
      { jsonrpc: '2.0', id: 2, method: 'ping' },
      { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    ].map((m) => JSON.stringify(m)).join('\n') + '\n';
    const r = spawnSync(process.execPath, [MASTER, '--project', project], { input: req, encoding: 'utf8', timeout: 8000 });
    const rows: Array<{ id: number; result?: unknown; error?: { code: number; message: string } }> = [];
    const junk: string[] = [];
    for (const line of String(r.stdout || '').split('\n')) {
      if (!line.trim()) continue;
      try { rows.push(JSON.parse(line)); } catch { junk.push(line.slice(0, 120)); }
    }
    expect(junk, `stdout 有⛔ 是 JSON 的行（协议面被污染）：${junk.join(' | ')}`).toEqual([]);
    expect(rows.length, `该有 3 颗回包，现读 ${rows.length} 颗；stderr=${String(r.stderr).slice(0, 300)}`).toBe(3);
    const byId = new Map(rows.map((x) => [x.id, x]));
    // 版本那颗⛔ 在测试里抄第二份字面量：现读 shim 自己声明的那颗 const（正件＝同一颗源）。
    const declared = /const PROTOCOL_VERSION = '([^']+)'/.exec(fs.readFileSync(MASTER, 'utf8'));
    expect(declared, 'shim 不再声明 PROTOCOL_VERSION＝协议版本那颗轴变了，本闸射程要重数').toBeTruthy();
    expect((byId.get(1)!.result as { protocolVersion?: string }).protocolVersion).toBe(declared![1]);
    expect(byId.get(2)!.result).toEqual({});
    const t = byId.get(3)!;
    expect(t.error, `基座没开在那颗目录上还回清单＝把"连不上"吞成"这台端点零颗工具"：${JSON.stringify(t)}`).toBeTruthy();
    expect(String(t.error!.message)).toContain('连不上');
    expect(String(t.error!.message)).toContain('vv-mcp-');   // 报错要说出它连的是哪颗管（管道名算法的下游正件）
    expect(r.status, `回包齐了而进程非 0 退出＝炸在答完之后：${String(r.stderr).slice(0, 300)}`).toBe(0);
  });

  // R227／#152：这条边从 R200 起只有文本锚（`tauriMirror` ①-i 钉的是"shim 里写了那句模板串"），
  // 而 #151 那颗缺陷本体恰恰是**运行期**的——目录硬写 `surfaces:["mcp"]` 时文本看着完全正常。
  // 这里把假宿主摆成同进程的一颗命名管，让**真的那颗桥进程**来问 `sys.listTools`：交出去的是现读的
  // 清单还是抄的一份，当场量得到。⚠ 桩答的正文与真注册表是否一致，仍归成对判那几颗尺（本臂证的是传播链）。
  it('R227／#152：真桥进程在真管上问过 sys.listTools——目录按生效 surfaces 过滤、卡片正文逐字发到 agent 手里', async () => {
    // 管道名⛔ 在这再算一遍（那是本档第一族锁的靶子）：向 shim 自己要那颗函数——它早为台架导出了。
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(MASTER) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-r227-bridge-live-proj');
    const cards = [
      { id: 'fs.writeTextFile', title: '写正文', description: '卡片甲：会覆盖已有文件', perm: 'write', sideEffects: 'disk', requiresApproval: true, returns: '{written}', surfaces: ['ui', 'mcp'], schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
      { id: 'res.parseFile', title: '只看不写', description: '卡片乙', perm: 'read', sideEffects: 'none', requiresApproval: false, surfaces: ['ui'], schema: { type: 'object', properties: {} } },
    ];
    const asked: string[] = [];
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥拿到回包就 destroy()＝这边必然 ECONNRESET，⛔ 让它掀翻 worker */ });
      sock.on('data', (d) => {
        let msg: { id: number; tool: string };
        try { msg = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        asked.push(msg.tool);
        sock.write(JSON.stringify({ id: msg.id, ok: true, result: { tools: cards } }) + '\n');
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [MASTER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Array<{ id: number; result?: { tools?: Array<{ name: string; description: string; inputSchema: unknown }> }; error?: { message: string } }> = [];
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c: string) => { stderr += c; });
    let outBuf = '';
    const gotRows = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl: number;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line));
        }
        if (rows.length >= 2) res();
      });
    });
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }) + '\n');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
      // 有界等满（名册 490/492：起手⛔ 等一把就转储＝静默假红），到点由现读的颗数说话。
      await Promise.race([gotRows, new Promise((res) => setTimeout(res, 8000))]);
      expect(asked, `桥没在真管上问过 sys.listTools（现读：${asked.join(',') || '零枪'}）`).toContain('sys.listTools');
      expect(rows.length, `该有 2 颗回包，现读 ${rows.length} 颗；stderr=${stderr.slice(0, 200)}`).toBe(2);
      const tools = rows.find((r) => r.id === 2)?.result?.tools;
      expect(tools, `tools/list 没回清单：${JSON.stringify(rows.find((r) => r.id === 2)?.error ?? rows)}`).toBeTruthy();
      expect(tools!.map((t) => t.name), '只吃 mcp 面那颗却两颗都发出去了＝#151 那颗缺陷（目录硬写 surfaces）回来了')
        .toEqual(['fs.writeTextFile']);
      const card = tools![0];
      expect(card.description, '卡片正文没逐字发到 agent 手里＝#150 那条传播链断了').toContain('卡片甲：会覆盖已有文件');
      expect(card.description).toContain('perm=write');
      expect(card.description).toContain('sideEffects=disk');
      expect(card.description).toContain('须用户批准');
      expect(card.description).toContain('回值={written}');
      expect(card.inputSchema, '发给 agent 的 schema 该是契约那份原样').toEqual(cards[0].schema);
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);   // ⛔ 吃 vitest 那颗 5s 默认帽：本臂真起进程、真连管，预算得大于内部那 8s 的有界等
});

describe('R238／#170 分帧按**字节**攒（一块切开的中文⛔ 变两个 U+FFFD）', () => {
  it('那颗中文的三颗内部切点逐一试：整行照原样回来・半颗字不当一行（旧形这一格当场坏＝夹具资格）', async () => {
    const { frameLines } = await import('../../extension/src/mcpBridge');
    const body = '{"id":1,"tool":"fs.writeTextFile","args":{"path":"a.v","content":"电源"}}';
    const m = Buffer.concat([Buffer.from(body, 'utf8'), Buffer.from('\n')]);
    const first = m.indexOf(0xE7);   // 电＝E7 94 B5
    expect(first, '夹具里没有那颗三字节中文').toBeGreaterThan(0);
    const naive = m.subarray(0, first + 1).toString('utf8') + m.subarray(first + 1).toString('utf8');
    expect(naive.includes(body), '旧形（每块各 toString）在这一格里没坏＝两形分不开，这颗尺恒绿').toBe(false);
    for (let cut = first; cut < first + 3; cut++) {
      const st = { pending: Buffer.alloc(0) };
      expect(frameLines(st, m.subarray(0, cut)), `切在 ${cut}：半颗字被当成一行交回`).toEqual([]);
      expect(frameLines(st, m.subarray(cut)), `切在 ${cut}：补齐后半颗就丢行`).toEqual([body]);
      expect(st.pending.length, `切在 ${cut}：整行吃完还留着字节`).toBe(0);
    }
  });

  it('一块里两行照分・没等到换行那半截照留（下一拍拼得回来）', async () => {
    const { frameLines } = await import('../../extension/src/mcpBridge');
    const st = { pending: Buffer.alloc(0) };
    expect(frameLines(st, Buffer.from('{"a":1}\n{"b":2}\n{"c"', 'utf8'))).toEqual(['{"a":1}', '{"b":2}']);
    expect(st.pending.toString('utf8')).toBe('{"c"');
  });

  it('没有换行的巨物：刚好两倍帽还在等・越过去交 null 让调用方掐线', async () => {
    const { frameLines } = await import('../../extension/src/mcpBridge');
    const st = { pending: Buffer.alloc(0) };
    expect(frameLines(st, Buffer.alloc(1024 * 1024 * 2)), '两倍帽这一档⛔ 掐线（旧形同判）').toEqual([]);
    expect(frameLines(st, Buffer.from('x'))).toBeNull();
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
