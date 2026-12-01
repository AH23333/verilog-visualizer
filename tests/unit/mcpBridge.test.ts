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
  it('桌面壳的取桥路径仍指到那颗正本（消费点改名要当场红；R344 后桌面单侧）', () => {
    expect(read('src-tauri/src/agent.rs')).toMatch(/join\("mcp"\)\.join\("mcp-server\.cjs"\)/);
  });
  // R208／#121：桥脚本吃契约旋钮。桥本体在真宿主进程里跑（vitest 打不进 stdio 往返），所以这里钉**接线**：
  // 记账源＝sys.listTools 的行（⛔ 第二份工具表）、消费点＝tools/call 的超时与并发帽、手抄字面量只剩回落位。
  it('R208／#121：超时/并发帽的源＝契约旋钮（fetchToolMeta 记账、tools/call 消费、字面量只剩回落）', () => {
    const src = read('mcp/mcp-server.cjs');
    expect(src).toContain('knobMap = new Map(tools.map((t) => [t.id, {');
    // 反向自证扫查收获②：本格修前只钉**消费**（knob.timeoutMs 怎么吃）⛔ 钉**记账**——把 knobMap 的
    // timeoutMs 提取臂摘成恒 undefined，整格照绿（契约旋钮静默失效）。记账维补上：
    expect(src, '记账维：契约 timeoutMs 真被提取进 knobMap（摘了＝旋钮源头断，消费臂空转）')
      .toContain("timeoutMs: typeof t.timeoutMs === 'number' && t.timeoutMs > 0 ? t.timeoutMs : undefined");
    // 2026-11-07 块一：审批窗的记账源＝静态∥动态两颗标（dynamicApproval＝工程外三档/降级警示卡——
    // 只吃静态那颗，动态卡的人读卡超 30s 桥先丢回包、点了照落盘＝R167d 借尸还魂；桌面 cargo 钉生产那半）。
    expect(src, '审批窗记账源：dynamicApproval 也要进 approvalSet（摘了＝动态卡被 30s 剪）')
      .toContain('t.requiresApproval || t.dynamicApproval');
    // ⚠ R227 改这一颗的判据形状（⛔ 放宽，按同一维加严）：旧串 `knob.timeoutMs || (approvalSet…)` 已被
    // `Math.max(knob.timeoutMs || 0, APPROVAL_WINDOW_MS)` 取代——要人点头的那颗，等人的时间⛔ 被契约的
    // `timeoutMs` 剪短（那一维由 cargo `approval_window_precedes_the_agent_wait` 双向钉 540s < 那颗窗口）。
    // 两条都在场才叫"源＝契约旋钮"：非审批工具仍直接吃 `timeoutMs`，审批工具取 max。
    expect(src).toMatch(/Math\.max\(knob\.timeoutMs \|\| 0, APPROVAL_WINDOW_MS\)/);
    expect(src).toMatch(/:\s*\(knob\.timeoutMs \|\| 30000\)/);
    // ⚠ N3（cancelled 登记簿）后，acquireSlot 与 try 之间隔着立碑段＋inflight.set——
    // 钉三颗接线点（判据不变：帽在消费、callPipe 在 try 里、finally 恒放），⛔ 钉"它们紧挨着"。
    expect(src).toMatch(/await acquireSlot\(name\);/);
    expect(src).toMatch(/try \{\s*const r = await callPipe/);
    expect(src).toMatch(/finally \{\s*inflight\.delete\(id\);\s*releaseSlot\(name\);\s*\}/);
    expect(src).toContain('maxConcurrent');
  });

  // R227：那颗桥是**发进包里的可执行文件**（`tauri.conf.json` 的 bundle.resources／`agent.rs` 那处
  // spawn；R344 后桌面单侧——扩展侧旧 `agentRuntime.ts` 的那处 spawn 随 AI 面整颗摘除），而全仓⛔ 一颗
  // 尺校验过它的语法——R208／#121 把 `acquireSlot`／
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
    const { frameLines } = await import('../../shared/lineFraming');   // R270／#186：主人搬进 shared（两处消费者吃同一颗）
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
    const { frameLines } = await import('../../shared/lineFraming');   // R270／#186：主人搬进 shared（两处消费者吃同一颗）
    const st = { pending: Buffer.alloc(0) };
    expect(frameLines(st, Buffer.from('{"a":1}\n{"b":2}\n{"c"', 'utf8'))).toEqual(['{"a":1}', '{"b":2}']);
    expect(st.pending.toString('utf8')).toBe('{"c"');
  });

  it('没有换行的巨物：刚好两倍帽还在等・越过去交 null 让调用方掐线', async () => {
    const { frameLines } = await import('../../shared/lineFraming');   // R270／#186：主人搬进 shared（两处消费者吃同一颗）
    const st = { pending: Buffer.alloc(0) };
    expect(frameLines(st, Buffer.alloc(1024 * 1024 * 2)), '两倍帽这一档⛔ 掐线（旧形同判）').toEqual([]);
    expect(frameLines(st, Buffer.from('x'))).toBeNull();
  });
  it('cjs 分帧与 shared 同夹具（反向自证扫查收获①·双实现同尺）：同一组切点/两倍帽打那颗手移植——桥 cjs 的 takeInbound 可漂而零尺红（修前实锤：把它改成每块先 toString 再攒，三格全绿）', () => {
    const req = createRequire(import.meta.url);
    const { takeInbound, MAX_LINE } = req('../../mcp/mcp-server.cjs') as {
      takeInbound: (st: { pending: Buffer }, c: Buffer) => { lines: string[]; overs: number; stalled: boolean };
      MAX_LINE: number;
    };
    const body = '{"id":1,"tool":"fs.writeTextFile","args":{"path":"a.v","content":"电源"}}';
    const m = Buffer.concat([Buffer.from(body, 'utf8'), Buffer.from('\n')]);
    const first = m.indexOf(0xE7);
    expect(first, '夹具里没有那颗三字节中文').toBeGreaterThan(0);
    for (let cut = first; cut < first + 3; cut++) {
      const st = { pending: Buffer.alloc(0) };
      expect(takeInbound(st, m.subarray(0, cut)).lines, `cjs 切在 ${cut}：半颗字被当成一行交回`).toEqual([]);
      expect(takeInbound(st, m.subarray(cut)).lines, `cjs 切在 ${cut}：补齐后半颗就丢行`).toEqual([body]);
      expect(st.pending.length, `cjs 切在 ${cut}：整行吃完还留着字节`).toBe(0);
    }
    const st2 = { pending: Buffer.alloc(0) };
    expect(takeInbound(st2, Buffer.alloc(MAX_LINE * 2)).stalled, 'cjs 两倍帽这一档⛔ 掐线（与 shared 同判）').toBe(false);
    expect(takeInbound(st2, Buffer.from('x')).stalled, 'cjs 越过去要喊 stalled（让客户端⛔ 干等）').toBe(true);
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
  it('fs.delete 在 mcp 面（2026-11-04 松绑后）：快照不可用的工程内删除＝降级仍需确认（NOT_APPROVED）', async () => {
    // E20 后缺源＝NOT_FOUND 先响（桌面 L1970 同序）——降级支的夹具必须**在盘而快照收不动**（二进制档，E4 同款）：
    // ⚠ stub files Map 的 key＝`u.path` 形（带前导斜杠）
    vscode.state.files.set('/d:/p/x.v', new Uint8Array([0x50, 0x4b, 0x00, 0x07, 0x68]));
    const r = await line({ id: 3, tool: 'fs.delete', args: { uri: 'D:/p/x.v' } });
    expect(r.code, '快照不可用还静默免弹＝回退网有洞').toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.join('\n')).toContain('快照不可用');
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
  // N5（2026-11-04）：host.getConfig 进 mcp 面——agent 现读生效设置的合法路（此前只有 rpc 面，
  // agent 只好读 .vscode/settings.json 原文猜生效值）。对账钉：契约面＋真打＋幂等三格。
  it('N5：host.getConfig 在 mcp 面真打可达＋只读幂等三格齐（perm=read ∧ sideEffects=none ∧ idempotent）', async () => {
    const r = await line({ id: 40, tool: 'host.getConfig', args: {} });
    expect(r.ok, `host.getConfig 在 mcp 面被拦（surfaces 未开？）：${JSON.stringify(r)}`).toBe(true);
    for (const k of ['compile', 'sandbox', 'bindings', 'agent'] as const) {
      expect(r.result, `回包缺 ${k} 段（契约 returns 那行说过有）`).toHaveProperty(k);
    }
    // 幂等对账：契约三格必须为只读幂等（ annotations N1 的 readOnlyHint/idempotentHint 同源）
    const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')) as {
      tools: Record<string, { perm?: string; sideEffects?: string; idempotent?: boolean; surfaces?: string[] }>;
    };
    const ct = contract.tools['host.getConfig'];
    expect(ct.surfaces, '契约面要同时开着 rpc 与 mcp').toEqual(['rpc', 'mcp']);
    expect([ct.perm, ct.sideEffects, ct.idempotent], '只读幂等三格⛔ 缺').toEqual(['read', 'none', true]);
    // 连打两枪回包逐字相等＝幂等的面（⛔ 只信契约说自己幂等）
    const r2 = await line({ id: 41, tool: 'host.getConfig', args: {} });
    expect(JSON.stringify(r2.result)).toBe(JSON.stringify(r.result));
  });
  // D1（2026-11-04 扩展 MCP 面审计 → 用户拍板＋**三档口径**）：工程内默认允许不加围栏；
  // 工程外三档 ask（缺省每次询问）/auto（常规免问＋审计）/full（完全不拦只记账）。
  it('D1① ask 档（缺省）：工程外写入弹三选一确认，无人点＝NOT_APPROVED＋可操作出路', async () => {
    vscode.seedText('D:/other/docs/note.md', 'hello');
    const r = await line({ id: 30, tool: 'fs.duplicateFile', args: { uri: 'D:/other/docs/note.md' } });
    expect(r.ok, `ask 档缺省态工程外竟放行：${JSON.stringify(r)}`).toBe(false);
    expect(r.code, '被拦按"人没点授权票"结算').toBe('NOT_APPROVED');
    expect(r.message).toContain('每次询问');
    expect(String(r.hint ?? ''), 'hint 必须给三选一与设置页档位（⛔ 硬邦邦的失败）').toContain('本会话允许');
    expect(String(r.hint ?? '')).toContain('allowOutsideProject');
    expect(vscode.state.warnMessages.join('\n'), '授权弹窗要喊出工程外目标').toContain('要动工程外目标');
  });
  it('D1② 黑名单 ask/auto 拦、full 不拦（用户原话「完全无限制」）；显式授权＝常规放行，工程内对照照放', async () => {
    const windir = String(process.env.SystemRoot || 'C:/Windows').replace(/\\/g, '/');
    for (const [dir, face] of [
      ['D:/', '盘符根本身'],
      [`${windir}/System32`, '系统目录'],
    ] as const) {
      const r = await line({ id: 31, tool: 'fs.createFolder', args: { dir, name: 'x' } });   // 缺省 ask 档
      expect(r.ok, `${dir} 在 ask 档竟被放行＝黑名单漏了`).toBe(false);
      expect(r.code).toBe('BAD_ARGS');
      expect(r.message, `${dir} 那张脸`).toContain(face);
    }
    // full 档＝黑名单也不拦，只记账（用户字面拍板）
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'full';
    const fullR = await line({ id: 34, tool: 'fs.createFolder', args: { dir: 'D:/', name: 'vv-full-ok' } });
    expect(fullR.ok, 'full 档连盘符根也不拦').toBe(true);
    // auto 档＝常规工程外免问直做
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'auto';
    vscode.seedText('D:/other/docs/note.md', 'hello');
    const on = await line({ id: 32, tool: 'fs.duplicateFile', args: { uri: 'D:/other/docs/note.md' } });
    expect(on.ok, 'auto 档常规工程外免问放行').toBe(true);
    vscode.seedText('D:/p/top.v', 'module top; endmodule\n');
    const inside = await line({ id: 33, tool: 'fs.duplicateFile', args: { uri: 'D:/p/top.v' } });
    expect(inside.ok, '工程内合法调用被误伤').toBe(true);
  });
  it('D1③ 兜底臂（反向自证扫查 2026-11-07 收获）：isOwnUi 豁免审批弹窗后，ask 档工程外直调由 handler 内 argUriScoped 拒 BAD_ARGS——这条臂此前 vitest 域零格（approvalWhen 主路遮蔽）', async () => {
    const { executeTool, CALLER_UI } = await import('../../extension/src/toolRegistry');
    vscode.seedText('D:/other/docs/note.md', 'hello');
    // ask 档（缺省）：自家 UI 直调＝审批豁免（approvalWhen 不弹），兜底臂必须接住
    const denied = await executeTool(ctx() as any, CALLER_UI, 'fs.duplicateFile', { uri: 'D:/other/docs/note.md' })
      .then(() => null, (e: unknown) => e);
    expect(denied, 'ask 档自家 UI 工程外直调竟放行＝兜底臂断了（approvalWhen 豁免后无人守门）').toMatchObject({ code: 'BAD_ARGS' });
    expect(String((denied as { message?: string }).message), '拒单要念工程外与档位').toContain('工程外');
    // auto 档对照：同 caller 同路径放行——拒的是 ask 档，不是这颗路径/这个身份
    vscode.state.configValues['verilogViz.mcp.allowOutsideProject'] = 'auto';
    const out = await executeTool(ctx() as any, CALLER_UI, 'fs.duplicateFile', { uri: 'D:/other/docs/note.md' }) as Record<string, unknown>;
    expect(out?.ok, 'auto 档自家 UI 工程外直调被拒＝兜底臂咬错档').toBe(true);
  });
  it('E1 真·内部炸的回包脸（2026-11-07 错误路径扫查）：HANDLER_ERROR＝笼统句＋原文截断 300＋traceId＋「不是你的实参问题」——原文透出＝两壳同口径的有意设计（桌面对照 errf 同样带 {e}），本格钉住截断与归因句', async () => {
    vscode.state.modalChoice = '允许';   // writeTextFile 静态审批档：点头后落到落笔那一发才炸
    const huge = `${'y'.repeat(360)}.v`;   // 文件名进错误原文 ⇒ 原文必然超 300＝截断行为被打到（⛔ 子目录形：父目录闸会先拒 NOT_FOUND）
    vscode.seedText(`D:/p/${huge}`, 'module b0; endmodule\n');   // 先种（这发不炸）＝覆写路径直落笔
    vscode.state.failWrites.push('yyyy');   // R184 钉子的故障注入：命中片段的那发 writeFile 当场抛
    const r = await line({ id: 50, tool: 'fs.writeTextFile', args: { uri: huge, content: 'module b; endmodule\n', overwrite: true } });
    expect(r.ok, `落盘炸被放行：${JSON.stringify(r)}`).toBe(false);
    expect(r.code, 'handler 裸抛必须折 HANDLER_ERROR（⛔ 裸抛穿桥＝R336 收编前的脸）').toBe('HANDLER_ERROR');
    expect(String(r.message), '归因句在场').toContain('handler 内部抛错');
    expect(String(r.message), '内部原文透出＝有意（桌面 errf 同口径带 {e}）——钉住，谁掐断谁红').toContain('写盘被挡');
    expect(String(r.message).length, `原文必须截断 300（⛔ 整颗内部错误原文漏给 agent）：${String(r.message).length}`).toBeLessThanOrEqual(350);
    expect(String(r.hint ?? ''), 'hint 要摘清实参责任并指去查账').toContain('不是你的实参问题');
    expect(String(r.hint ?? '')).toContain('sys.readAudit');
    expect(String(r.traceId ?? ''), 'traceId 在场＝agent 能按号查账').toMatch(/^[0-9a-f]{8}$/);
  });
  it('E2 审批超时 fail-closed（双壳对齐桌面 540s 帽）：modal 无人点＝到点拒⛔ 永久挂——桌面 R167d「弹窗挂屏骗人」那颗洞的扩展壳同款收口', async () => {
    const { __setApprovalTimeoutForTest } = await import('../../extension/src/toolRegistry');
    __setApprovalTimeoutForTest(60);
    vscode.state.modalDelayMs = 5000;   // 人比帽慢得多（生产形＝人不在）＝帽必须先响
    vscode.seedText('D:/p/.vv/keep.txt', 'x');   // .vv 开户＝审计写档前提（extensionHost R190 同款夹具）
    try {
      const r = await line({ id: 51, tool: 'fs.writeTextFile', args: { uri: 'e2-cap.v', content: 'module e2; endmodule\n' } });
      expect(r.ok, `超时后竟放行：${JSON.stringify(r)}`).toBe(false);
      expect(r.code, '审批超时下落＝NOT_APPROVED（⛔ HANDLER_ERROR＝把"人没点"说成"工具炸了"）').toBe('NOT_APPROVED');
      // 句面与桌面同形：超时与摇头**同句不分**（分了＝agent 拿「人不在」当自动重试的理由；桌面原句 mcpserver.rs L3670）
      expect(String(r.message), '回包句面要与桌面同形（超时⛔ 单列）').toContain('用户未批准');
      expect(String(r.message)).toContain('没人看见');
      expect(String(r.message), '帽秒数括注位要在（本格帽＝测试口 60ms⇒念 0s；生产 540s 的同数钉归 tauriMirror ①-e2）').toContain('s 内没人看见');
      // 账面分：超时那颗 note 进账可查（查账要知道是超时，重试策略不给分叉）
      // （审计行是 fire-and-forget 缓冲——30 行/5s 才自然落盘；台架先冲再读，extensionHost 同款先例）
      const { flushAudit } = await import('../../extension/src/apiAudit');
      await flushAudit(ctx() as never);
      const audit = await line({ id: 56, tool: 'sys.readAudit', args: { limit: 5 } });
      const auditLines = (audit.result?.lines ?? []) as Array<Record<string, unknown>>;
      const lastLine = JSON.stringify(auditLines[auditLines.length - 1] ?? {});
      expect(lastLine, '账行那颗 note 要分出「审批超时」（账面分、回包面不分；readAudit 尾部＝最新）').toContain('审批超时');
      // 写面零落盘：超时后人再点也没人等（fail-closed 的正件——R167d 的「真落盘而 agent 已走」⛔ 复刻）
      expect(vscode.state.writeCalls.filter((w) => w.path.includes('e2-cap')).length, '超时拒后写面竟落盘＝帽白装了').toBe(0);
    } finally {
      __setApprovalTimeoutForTest(null);   // ⛔ 连坐邻格（540s 台架等不起）
    }
  });
  it('E3 junction 绕过路径分域（P1-③ 扩展壳对齐桌面）：根内 junction 指根外已存在目标＝按真路径重判（字面时代直放＝两壳分岔）；灾难级目标⇒BAD_ARGS⛔ 进三选一', async () => {
    if (process.platform !== 'win32') return;   // 与桌面 cargo 格 #[cfg(windows)] 同款守护
    const tmp = fs.realpathSync(os.tmpdir());
    const tag = `vv-e3-${process.pid}-${Date.now()}`;
    const outDir = path.join(tmp, `${tag}-out`);        // 工程外的真目标
    const rootDir = path.join(tmp, `${tag}-root`);      // 工程根（真盘——realpathSync 走真 fs，stub 内存 fs 管不着这颗判定）
    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(rootDir, { recursive: true });
    fs.symlinkSync(outDir, path.join(rootDir, 'linkdir'), 'junction');
    try {
      vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(rootDir), name: 'p', index: 0 }] });
      // 判域结果只看闸面（写盘走 stub 内存件＝不真落）：字面 linkdir 在根内，旧形直放＝分岔本体
      const r = await line({ id: 52, tool: 'fs.createFile', args: { dir: 'linkdir', name: 'x.v' } });
      expect(r.ok, `根内 junction 指根外竟直放（字面判域被绕过）：${JSON.stringify(r)}`).toBe(false);
      expect(r.code, 'ask 档工程外＝弹卡无人点＝拒（与桌面同一下落）').toBe('NOT_APPROVED');
      expect(vscode.state.warnMessages.join('\n'), '弹卡要念真下落（canon 换的 rel）').toContain('工程外');
      // 灾难级：junction 指 Windows 目录 ⇒ BAD_ARGS（⛔ 进三选一——弹了＝允许票能开到灾难级）
      const winDir = String(process.env.SystemRoot || 'C:/Windows');
      fs.rmSync(path.join(rootDir, 'linkdir'), { force: true });
      fs.symlinkSync(winDir, path.join(rootDir, 'linkdir'), 'junction');
      const r2 = await line({ id: 53, tool: 'fs.createFile', args: { dir: 'linkdir', name: 'y.v' } });
      expect(r2.ok).toBe(false);
      expect(r2.code, 'junction 指灾难级＝BAD_ARGS 当场拒').toBe('BAD_ARGS');
      expect(String(r2.message)).toContain('灾难级');
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
  it('E4 fs.delete 降级支回包键（两壳变体面对账缺口的扩展壳单侧钉）：快照收不动（二进制档）⇒降级弹卡＋回包带 snapshotDegraded 念原因——条件支键集⛔ 静默消失', async () => {
    // 二进制档＝collectDeleteSnapshot 收不动（snapshotConsumer 罩过的降级族之一）；
    // 工程内降级⇒approvalWhen 弹「快照不可用」卡（⛔ 免弹）⇒点头后照删，回包必须带 degraded 那句说透。
    // ⚠ stub files Map 的 key＝`u.path` 形（带前导斜杠 `/d:/p/...`）——直 set 照那颗折形，⛔ 'D:/' 形
    vscode.state.files.set('/d:/p/bin.dat', new Uint8Array([0x50, 0x4b, 0x00, 0x07, 0x68]));   // 带 NUL＝二进制判据命中
    vscode.state.modalChoice = '允许';
    const r = await line({ id: 54, tool: 'fs.delete', args: { uri: 'bin.dat' } });
    expect(r.ok, `降级删除没走通：${JSON.stringify(r)}`).toBe(true);
    expect(vscode.state.warnMessages.join('\n'), '降级卡没弹（快照不可用要人点头＝⛔ 免弹）').toContain('快照不可用');
    expect(r.result?.snapshotDegraded, '降级支回包缺 snapshotDegraded 键＝agent 以为有网兜底').toContain('二进制');
    // 对照：健康档删除＝snapshotDegraded 键缺席（条件支只长在真降级的下落上，⛔ 恒 null 装饰）
    vscode.seedText('D:/p/ok.v', 'module ok; endmodule\n');
    const r2 = await line({ id: 55, tool: 'fs.delete', args: { uri: 'ok.v' } });
    expect(r2.ok).toBe(true);
    expect('snapshotDegraded' in (r2.result ?? {}), '健康支也带 degraded 键＝条件支变装饰').toBe(false);
  });
  it('E5 会话旗根绑（P1-① 扩展壳同款）：A 点的「本会话允许」⛔ 漏给 B——同窗口换工程不换进程，旗只认点头的根', async () => {
    // ① A（D:/p）：工程外三选一点「本会话允许」⇒旗绑 D:/p，同根再打＝免问直放
    vscode.seedText('D:/other/docs/note.md', 'hello');
    vscode.state.modalQueue.push('本会话允许');
    const a1 = await line({ id: 61, tool: 'fs.duplicateFile', args: { uri: 'D:/other/docs/note.md' } });
    expect(a1.ok, `A 的首次授权没走通：${JSON.stringify(a1)}`).toBe(true);
    const a2 = await line({ id: 62, tool: 'fs.duplicateFile', args: { uri: 'D:/other/docs/note.md' } });
    expect(a2.ok, 'A 同根第二枪该免问（会话旗生效）').toBe(true);
    // ② 同窗口换工程 B（D:/q）＝不换进程：旗若裸布尔就漏过来了
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/q'), name: 'q', index: 0 }] });
    const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
    __resetAuditForTest();
    const b1 = await line({ id: 63, tool: 'fs.duplicateFile', args: { uri: 'D:/other/docs/note.md' } });
    expect(b1.ok, `A 的会话授权漏给了 B（换工程不换进程＝「重启即消」破）：${JSON.stringify(b1)}`).toBe(false);
    expect(b1.code, 'B 的工程外该重新走三选一（无人点＝拒）').toBe('NOT_APPROVED');
    expect(vscode.state.warnMessages.join('\n'), 'B 的工程外要重新弹卡').toContain('要动工程外目标');
  });
  it('E6 实参 trim 行为差收口（⛔ 改写只拒）：argUri 不再裁首尾空白——带空白的名字是真名（桌面 api_rel 不裁，同一枪两壳落同一颗档）', async () => {
    const { argUri } = await import('../../extension/src/toolRegistry');
    const root = vscode.Uri.file('D:/p');
    // ① 前导空白＝档名的一部分（旧形 trim 静默裁成 'ws.v'＝改写）
    const u = argUri('  ws.v', root);
    expect(u.fsPath.replace(/\\/g, '/'), '首尾空白被裁＝改写实参（落到别人那颗档）').toContain('/  ws.v');
    expect(u.fsPath.replace(/\\/g, '/'), '裁了＝落在 ws.v 上').not.toMatch(/\/ws\.v$/);
    // ② 整串空白＝空实参同一下落（R414 同族：一句空白点名整棵工程）
    let code = '';
    try { argUri('   ', root); } catch (e) { code = String((e as { code?: string }).code ?? ''); }
    expect(code, '整串空白没拒').toBe('BAD_ARGS');
    // ③ 正常名照旧（不裁不需要裁的）
    expect(argUri('top.v', root).fsPath.replace(/\\/g, '/')).toContain('/top.v');
  });
  it('E7 丢账进 verdict（R184 方向钉）：日档滚动超帽⇒lost>0⇒selfCheck 必报 attention＋findings 念丢账（丢了说成没事＝R184 复发；桌面侧缺此维＝台账移交第 5 件）', async () => {
    vscode.seedText('D:/p/.vv/keep.txt', 'x');   // .vv 开户
    // 滚动帽造丢账（⛔ failWrites 写炸——写炸＝缓冲回挂⛔ 记 lost，apiAudit L182 注释：「行还在缓冲里就没丢」；
    // 日档帽 500→裁 400 是真丢的一条）：501 行进账 ⇒ flush 滚动裁 ⇒ lost>0
    const { auditToolCall, flushAudit } = await import('../../extension/src/apiAudit');
    for (let i = 0; i < 501; i++) auditToolCall(ctx() as never, { ref: 'sys.listTools', subject: 'agent', verdict: 'auto', ms: 0.1, args: {}, traceId: `e7${String(i).padStart(4, '0')}aa` });
    await new Promise((r) => setTimeout(r, 10));   // fire-and-forget 的 vvReady 先落
    await flushAudit(ctx() as never);
    const r = await line({ id: 71, tool: 'sys.selfCheck', args: {} });
    expect(r.ok, `selfCheck 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect(r.result?.audit?.lost, '滚动裁了行而 lost 没数＝丢了连数都没有').toBeGreaterThan(0);
    expect(r.result?.verdict, '丢着账还报 ready＝R184 复发（把丢了说成没事）').toBe('attention');
    expect((r.result?.findings ?? []).join('\n'), 'findings 没念丢账').toContain('丢账');
  });
  // ── verdict 七维折法逐维钉（E7 已钉 lost 维；extensionHost 的 D2/R434 格钉了 rejects/notes 两维
  //    与 readError 的 findings 半——readError 的 **verdict** 半、ready 维、契约外注册维此前无格）。
  //    每格夹具只触一颗维（audit.ready=true 隔离钉在每格里），反向自证＝摘该维恰该格红。
  it('E8 verdict 维·审计未开户：无 .vv/⇒ready=false 必拉 attention——未开户报 ready＝agent 以为调用有账可查', async () => {
    const r = await line({ id: 81, tool: 'sys.selfCheck', args: {} });   // D:/p 裸根（无 .vv）⇒唯一该响的维＝!ch.ready
    expect(r.ok, `selfCheck 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect(r.result?.audit?.ready, '无 .vv/ 而 ready=true＝开户状态在撒谎').toBe(false);
    expect(r.result?.verdict, '未开户没拉 attention＝「调用不留账」被说成没事').toBe('attention');
    expect((r.result?.findings ?? []).join('\n')).toContain('未开户');
  });
  it('E9 verdict 维·覆盖档读不动：api.json 在场而读不动⇒attention＋findings 念读不出来——⛔ 折成「没那份档」继续 ready（R434 三态的 verdict 半）', async () => {
    vscode.seedText('D:/p/.vv/api.json', '{"tools":{}}');
    vscode.state.failReads = ['.vv/api.json'];
    vscode.state.failReadCode = 'NoPermissions';   // ⛔ FileNotFound 码（那会被折成「档不在」，R434 夹具同款）
    const r = await line({ id: 82, tool: 'sys.selfCheck', args: {} });
    expect(r.ok, `selfCheck 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect(String(r.result?.override?.readError ?? ''), '在场读不动＝readError 要交得出哪颗档').toContain('api.json');
    expect(r.result?.audit?.ready, '夹具没隔干净：.vv 在＝开户维不该响').toBe(true);
    expect(r.result?.verdict, '读不动还报 ready＝用户写的收窄静默失效').toBe('attention');
    expect((r.result?.findings ?? []).join('\n')).toContain('读不出来');
  });
  it('E10 verdict 维·授权档案读不动：grants 在场而读不动⇒attention——闸③当作未设置是事实，装没事＝谎', async () => {
    vscode.seedText('D:/p/.vv/api.grants.json', '{"subjects":{},"profiles":{}}');
    vscode.state.failReads = ['.vv/api.grants.json'];
    vscode.state.failReadCode = 'NoPermissions';
    const r = await line({ id: 83, tool: 'sys.selfCheck', args: {} });
    expect(r.ok, `selfCheck 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect(String(r.result?.grants?.readError ?? '')).toContain('api.grants.json');
    expect(r.result?.audit?.ready, '夹具没隔干净').toBe(true);
    expect(r.result?.verdict, '档案读不动还报 ready').toBe('attention');
    expect((r.result?.findings ?? []).join('\n')).toContain('读不出来');
  });
  it('E11 verdict 维·契约外注册：registry 有契约查无的工具⇒attention＋findings 点名——契约说谎那半是真故障（闸①会以 not-registered 拒它）', async () => {
    vscode.seedText('D:/p/.vv/keep.txt', 'x');   // .vv 开户＝隔开 ready 维（否则 attention 被它顶缸＝钉空转）
    const { registerTool } = await import('../../extension/src/toolRegistry');
    registerTool({ id: 'bogus.offcontract', title: 'bogus', description: 'd', schema: { type: 'object', properties: {} }, handler: async () => ({}) });
    const r = await line({ id: 84, tool: 'sys.selfCheck', args: {} });
    expect(r.ok, `selfCheck 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect(r.result?.drift?.registeredOffContract, 'bogus 没进漂移数').toContain('bogus.offcontract');
    expect(r.result?.verdict, '契约外注册还报 ready＝闸①会拒的工具被说成没事').toBe('attention');
    expect((r.result?.findings ?? []).join('\n')).toContain('bogus.offcontract');
  });
  it('E12 selfCheck 嵌套层形状单侧钉（台账移交④的扩展壳半）：顶层 12 键/audit 段 9 键/denials 行 7 键/drift 2 键/caller 3 键——键改名或掉键＝agent 消费端静默断（cargo 对账侧仍欠，此格＝TS 侧基准）', async () => {
    const { auditDay } = await import('../../extension/src/apiAudit');
    const mk = (over: Record<string, unknown>) => JSON.stringify({ ts: '2026-11-07T00:00:00.000Z', traceId: 'e12aa001', tool: null, ref: 'sys.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 0.1, argsDigest: '', configHash: 'h', ...over });
    vscode.seedText(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`, [
      mk({}),
      mk({ traceId: 'e12aa002', ref: 'fs.delete', tool: 'fs.delete', verdict: 'denied', note: '人摇头' }),
      mk({ traceId: 'e12aa003', ref: 'host.compile', tool: 'host.compile', verdict: 'surface-denied', note: 'mcp 面无此工具' }),
    ].join('\n') + '\n');
    const r = await line({ id: 85, tool: 'sys.selfCheck', args: {} });
    expect(r.ok, `selfCheck 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    const keys = (o: unknown) => Object.keys(o as object).sort();
    expect(keys(r.result), '顶层键集变了').toEqual(['apiVersion', 'audit', 'caller', 'contractTools', 'drift', 'findings', 'grants', 'override', 'registeredTools', 'schemaVersion', 'surfacesGlobal', 'verdict']);
    expect(keys(r.result.audit), 'audit 段键集变了（桌面侧对账基准）').toEqual(['byVerdict', 'date', 'denials', 'exists', 'lastError', 'lost', 'pending', 'ready', 'total']);
    expect(keys(r.result.drift)).toEqual(['pendingHandlers', 'registeredOffContract']);
    expect(keys(r.result.caller)).toEqual(['interactive', 'subject', 'surface']);
    expect(r.result.audit.total, '三行种子账只数到两颗＝读侧被裁').toBe(3);
    expect(r.result.audit.denials, 'denied＋surface-denied 两行都该进最近拒单').toHaveLength(2);
    for (const d of r.result.audit.denials) {
      expect(keys(d), 'denials 行内键集变了（note 缺席＝①-e8 那颗条件性破了：有 note 的账行进包必须带 note 键）').toEqual(['channel', 'note', 'ref', 'subject', 'traceId', 'ts', 'verdict']);
    }
  });
  it('E13 回包 id 回声（协议基本面·此前只有数字 id 的钉）：串 id 逐字回／id=0 被 ?? 守住／缺 id 回 null——agent 按 id 对号收包，串 id 被吃掉＝那发挂起到超时', async () => {
    const s = await line({ id: 'req-abc-1', tool: 'sys.ping', args: {} });
    expect(s.id, '串 id 没逐字回（桌面 req.get("id").cloned() 同一下落＝verbatim 回声）').toBe('req-abc-1');
    const z = await line({ id: 0, tool: 'sys.ping', args: {} });
    expect(z.id, 'id=0 被 ?? 改成 null＝对号错乱（0 是合法 id，?? 只挡 null/undefined）').toBe(0);
    const n = await line({ tool: 'sys.ping', args: {} });
    expect(n.id, '缺 id＝回 null（桌面 unwrap_or(Value::Null) 同一下落）').toBeNull();
    expect(n.ok).toBe(true);
  });
  it('E14 describeTool 的 recent 行形状（E12 同族的另一消费面）：行内 ts/verdict/subject/channel/ms/traceId＋note 条件在场——按 ref 聚合所以⛔ 带 ref，带 ms（预演要看耗时），与 selfCheck denials 的差集是有意的', async () => {
    const { auditDay } = await import('../../extension/src/apiAudit');
    // ⚠ 夹具资格：fs.delete 的契约 ref＝`verilogViz.deleteFile`（命令式，⫦ 工具 id）——recent 按 ref 聚合，
    //   账行 ref 用 id 写＝空册（这正是注释那句「⛔ 用 tool」存在的理由，本格顺带钉住 ref⫦id 的读法）
    const mk = (over: Record<string, unknown>) => JSON.stringify({ ts: '2026-11-07T00:00:00.000Z', traceId: 'e14aa001', tool: null, ref: 'verilogViz.deleteFile', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1.5, argsDigest: '', configHash: 'h', ...over });
    vscode.seedText(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`, [
      mk({}),
      mk({ traceId: 'e14aa002', verdict: 'denied', note: '人摇头' }),
      mk({ traceId: 'e14aa003', ref: 'sys.ping' }),   // 别家 ref＝⛔ 混进这颗的 recent
    ].join('\n') + '\n');
    const r = await line({ id: 86, tool: 'sys.describeTool', args: { tool: 'fs.delete' } });
    expect(r.ok, `describeTool 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    const recent = (r.result?.recent ?? []) as Array<Record<string, unknown>>;
    expect(recent, '按 ref 聚合：fs.delete 两行在场＋sys.ping 那行⛔ 混进').toHaveLength(2);
    const keys = (o: unknown) => Object.keys(o as object).sort();
    expect(keys(recent[0]), '无 note 行＝6 键（note 条件在场方向与账行①-e8 同）').toEqual(['channel', 'ms', 'subject', 'traceId', 'ts', 'verdict']);
    expect(keys(recent[1]), '有 note 行＝7 键').toEqual(['channel', 'ms', 'note', 'subject', 'traceId', 'ts', 'verdict']);
    expect(recent[1]?.traceId, '按号查账那颗针').toBe('e14aa002');
  });
  it('E15 readAudit 行数闸行为（①-e 常数钉的行为半·边界行为差真修）：缺省 50／帽 200／0 夹到 1／负数与小数⇒缺省 50（对齐桌面 as_u64 收编域）＋留尾不留头', async () => {
    const { auditDay, readAuditDayVerified, __resetAuditForTest } = await import('../../extension/src/apiAudit');
    const rows = Array.from({ length: 250 }, (_, i) => JSON.stringify({ ts: 'x', traceId: `e15${String(i).padStart(3, '0')}`, tool: null, ref: 'sys.ping', subject: 'a', channel: 'mcp', verdict: 'auto', ms: 1, argsDigest: '', configHash: 'h' }));
    vscode.seedText(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`, rows.join('\n') + '\n');
    // RT-08⑤ 封签迁移隔离：首枪审计读触发存量补签＋audit.seal 账行落缓冲（迁移本体有 auditMacChain 专格）——
    // 本格判的是行数闸口径不是迁移：先催迁移发生再清场；标记档已落⇒本轮不再重迁（sealMarkerOk 短路）。
    await readAuditDayVerified(ctx() as any, auditDay());
    __resetAuditForTest();
    const d = await line({ id: 88, tool: 'sys.readAudit', args: {} });
    expect(d.result?.lines, '缺省没按 50 送').toHaveLength(50);
    expect(d.result?.total, 'total＝整档行数（⛔ 把尾 N 行读成全天）').toBe(250);
    expect((d.result?.lines as Array<Record<string, unknown>>)[0]?.traceId, '留尾：缺省 50 的头＝第 200 行').toBe('e15200');
    await new Promise((r) => setTimeout(r, 0));   // 让 88 那枪自己的审计行落进缓冲（fire-and-forget 的 await vvReady 有一拍）
    const cap = await line({ id: 89, tool: 'sys.readAudit', args: { limit: 99999 } });
    // 2026-11-08 缓冲合并（E22 族）：88 那枪自己的审计行还在缓冲 ⇒ 合并后 total 比档行多一、
    // 尾部最新行＝上一枪（88）的缓冲行（ truthful「最新」）；档行尾部 e15249 退居次尾。
    expect(cap.result?.lines, 'limit 超帽没被夹到 200＝帽形同虚设').toHaveLength(200);
    expect(cap.result?.total, 'total＝档行 250＋88 的缓冲行（合并口径）').toBe(251);
    const capLines = cap.result?.lines as Array<Record<string, unknown>>;
    expect(capLines.at(-1)?.ref, '尾部最新＝上一枪自己的调用行（缓冲合并后 truthful 的「最新」）').toBe('sys.readAudit');
    expect(capLines.at(-2)?.traceId, '档行尾部＝e15249（缓冲合并没把档行裁错）').toBe('e15249');
    const one = await line({ id: 90, tool: 'sys.readAudit', args: { limit: 0 } });
    expect(one.result?.lines, 'limit 0 夹到 1（⛔ 交 0 行假装没账）').toHaveLength(1);
    // 边界行为差真修（2026-11-07）：桌面 as_u64 对负数/小数交 None⇒缺省 50；旧形扩展壳夹成 1/2 行＝同一枪两壳两种行数
    const neg = await line({ id: 91, tool: 'sys.readAudit', args: { limit: -5 } });
    expect(neg.result?.lines, '负数⇒缺省 50（桌面 as_u64 同下落；旧形夹成 1＝分岔）').toHaveLength(50);
    const frac = await line({ id: 92, tool: 'sys.readAudit', args: { limit: 2.5 } });
    expect(frac.result?.lines, '小数⇒缺省 50（桌面 as_u64 同下落；旧形 slice(-2.5)＝2 行＝分岔）').toHaveLength(50);
  });
  it('E16 describeTool 的 recent 召回窗＝200（⫦桌面 50＝台账移交第 6 件）：日档 60 行而目标行全在尾 50 之外时，窗 50＝一颗都召不回——同一颗账两壳两种「最近」', async () => {
    const { auditDay } = await import('../../extension/src/apiAudit');
    const mine = (i: number) => JSON.stringify({ ts: 'x', traceId: `e16m${i}`, tool: null, ref: 'verilogViz.deleteFile', subject: 'a', channel: 'mcp', verdict: 'auto', ms: 1, argsDigest: '', configHash: 'h' });
    const noise = (i: number) => JSON.stringify({ ts: 'x', traceId: `e16n${i}`, tool: null, ref: 'sys.ping', subject: 'a', channel: 'mcp', verdict: 'auto', ms: 1, argsDigest: '', configHash: 'h' });
    // 5 颗目标行全在头部（尾 50 全是别家噪音）⇒召回窗必须 >50 才看得见它们
    vscode.seedText(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`, [...Array.from({ length: 5 }, (_, i) => mine(i)), ...Array.from({ length: 55 }, (_, i) => noise(i))].join('\n') + '\n');
    const r = await line({ id: 93, tool: 'sys.describeTool', args: { tool: 'fs.delete' } });
    expect(r.ok, `describeTool 没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect((r.result?.recent ?? []) as unknown[], '召回窗退回 50＝5 颗目标行全在窗外（尾 50 全是别家）＝一颗都召不回').toHaveLength(5);
  });
  it('E22 缓冲合并（2026-11-08 真修）：还在缓冲的行要进「最近」视图——旧形只读档＝刚打完一枪读账看不到自己那枪（「调用没留账」假信号）', async () => {
    const { auditDay, flushAudit, readAuditDayVerified, __resetAuditForTest } = await import('../../extension/src/apiAudit');
    // ① 档上先有两行（昨日形状的老行）；再打两枪工具（它们的审计行还在缓冲没落盘）
    const old = (i: number) => JSON.stringify({ ts: 'x', traceId: `e22old${i}`, tool: null, ref: 'sys.ping', subject: 'a', channel: 'mcp', verdict: 'auto', ms: 1, argsDigest: '', configHash: 'h' });
    vscode.seedText(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`, [old(0), old(1)].join('\n') + '\n');
    // RT-08⑤ 封签迁移隔离（同 E15）：先催迁移再清场——本格判的是缓冲合并口径，⛔ 拿迁移的账行当证人。
    await readAuditDayVerified(ctx() as any, auditDay());
    __resetAuditForTest();
    await line({ id: 1, tool: 'sys.ping', args: {} });
    await line({ id: 2, tool: 'sys.listTools', args: {} });
    await new Promise((r) => setTimeout(r, 0));   // 审计行是 void 异步落（await vvReady 后才 push）——给一拍让它落进缓冲，⛔ 拿竞态当判据
    const r = await line({ id: 3, tool: 'sys.readAudit', args: { limit: 10 } });
    expect(r.ok, `readAudit 没走通：${JSON.stringify(r).slice(0, 160)}`).toBe(true);
    const refs1 = (r.result?.lines as Array<Record<string, unknown>>).map((l) => l.ref);
    expect(r.result?.total, 'total＝档 2 行＋缓冲里的 ping/listTools/readAudit 自己之外的前两枪（合并口径）').toBe(2 + 2);
    expect(refs1.slice(-2), '缓冲行（ping/listTools）要在「最近」尾部（旧形这里只有档行 e22old1）').toEqual(['sys.ping', 'sys.listTools']);
    // ② 催落盘后再读：内容不变（⛔ 双算），尾部行从「缓冲」变「档行」总数不动
    await new Promise((r) => setTimeout(r, 0));   // 先让 r 自己那枪的审计行落进缓冲（否则 flush 把它漏到缓冲里＝读数随竞态漂）
    await flushAudit(ctx() as never);
    const r2 = await line({ id: 4, tool: 'sys.readAudit', args: { limit: 10 } });
    expect(r2.result?.total, 'total＝档 5 行（2 老档＋flush 落的 ping/listTools/readAudit 三枪）＋缓冲 0——flush 后双算成 7 就是病').toBe(5);
    expect((r2.result?.lines as Array<Record<string, unknown>>).map((l) => l.ref).slice(-3)).toEqual(['sys.ping', 'sys.listTools', 'sys.readAudit']);
    // ③ 换日查询⛔ 混入缓冲行（缓冲的去处是今日档）
    const y = await line({ id: 5, tool: 'sys.readAudit', args: { date: '2020-01-01' } });
    expect(y.result?.total, '换日查询混进缓冲行＝把今天的账读到昨天').toBe(0);
    expect(y.result?.exists).toBe(false);
  });
  it('E23 compile.closure 根外闸（2026-11-08 深测续扫 hunt 真修·⇔桌面 arg_uri_rel/api_rel 同码同域）：根外 fsPath＝BAD_ARGS——旧形照跑闭包而读面圈在根内读不到它 ⇒ ok:true 却带「ENTRY_UNREADABLE 可能刚被改名或删掉」＝把根外在盘档说成坏档（8bd289c UI 面同族误导在 agent 面的那一半；桌面 schema 写明「工程内 fsPath」＝同一枪两壳两种下落）', async () => {
    vscode.seedText('D:/p/src/a.v', 'module a; endmodule\n');
    vscode.seedText('C:/tmp/ext.v', 'module ext; endmodule\n');
    // ① 根外绝对 fsPath（档真在盘上——旧形报「可能刚被改名或删掉」＝谎；摘闸反向自证抓的就是这张脸）
    const out = await line({ id: 130, tool: 'compile.closure', args: { uri: 'C:/tmp/ext.v' } });
    expect(out.ok, `根外入口竟放行：${JSON.stringify(out).slice(0, 160)}`).toBe(false);
    expect(out.code, '根外的码').toBe('BAD_ARGS');
    expect(String(out.message)).toContain('工程外');
    // ② 「..」穿越形 ⇒ 同码（argUri 的 joinPath 字面拼出根外，rootRel 折回 .. 形）
    const tr = await line({ id: 131, tool: 'compile.closure', args: { uri: '../outside.v' } });
    expect(tr.ok, '穿越形竟放行').toBe(false);
    expect(tr.code).toBe('BAD_ARGS');
    // ③ 工程内绝对 fsPath 照走（schema 承诺的形——桌面同收；闸⛔ 误伤）
    const inAbs = await line({ id: 132, tool: 'compile.closure', args: { uri: 'D:/p/src/a.v' } });
    expect(inAbs.ok, `工程内 fsPath 被误伤：${JSON.stringify(inAbs).slice(0, 160)}`).toBe(true);
    expect((inAbs.result?.files as string[]).join(','), '工程内闭包照常').toContain('src/a.v');
    // ④ 根相对照旧（正件）
    const rel = await line({ id: 133, tool: 'compile.closure', args: { uri: 'src/a.v' } });
    expect(rel.ok, `根相对被误伤：${JSON.stringify(rel).slice(0, 160)}`).toBe(true);
  });
  it('E24 Workspace Trust 受限模式·MCP 面同闸（2026-11-08）：桥面上写面/执行面同拦（executeTool 一颗闸全端点通吃）——桥照起、只读照答', async () => {
    (vscode.state.workspace as { trusted?: boolean }).trusted = false;   // 桩缺省 true；进受限模式
    vscode.seedText('D:/p/src/a.v', 'module a; endmodule\n');
    // ① 写面拦（file-write）
    const w = await line({ id: 140, tool: 'fs.writeTextFile', args: { uri: 'src/a.v', content: 'module b; endmodule' } });
    expect(w.ok, '受限模式写面竟放行').toBe(false);
    expect(w.code).toBe('BAD_REQUEST');
    expect(String(w.message)).toContain('受限模式');
    // ② 破坏面拦（delete）
    const d = await line({ id: 141, tool: 'fs.delete', args: { uri: 'src/a.v' } });
    expect(d.ok).toBe(false);
    expect(d.code, 'delete 的码').toBe('BAD_REQUEST');
    // ③ 执行面拦（sys.exec——信任闸在 allowShell 臂之前；本套件缺省不挂 shell 工具，就地挂上再验）
    (await import('../../extension/src/toolsShell')).registerShellTools();
    const x = await line({ id: 142, tool: 'sys.exec', args: { command: 'echo hi' } });
    expect(x.ok).toBe(false);
    expect(x.code).toBe('BAD_REQUEST');
    // ③+ 首拦通知每会话一次（MCP 面同达——三枪被拦只亮一次）
    const notices = vscode.state.infoMessages.filter((m) => m.includes('未受信任'));
    expect(notices.length, '三枪被拦只亮一次通知（⛔ 骚扰）').toBe(1);
    // ④ 只读照答（桥没死、读面活着）
    const p = await line({ id: 143, tool: 'sys.ping', args: {} });
    expect(p.ok, '受限模式只读面要活').toBe(true);
    const list = await line({ id: 144, tool: 'res.listProject', args: {} });
    expect(list.ok, '读面工具照走').toBe(true);
  });
  it('E25 换根重 ensure（2026-11-08 换根口径对账·⇔ 桌面 claim_bridge 同口径）：旧根管退役＋新根三闸重判——旧形桥粘旧根（移除/重排第一颗文件夹后老管替新根回话、新管「管道不存在」＝换根粘住族）', async () => {
    const { startMcpBridge, restartMcpBridgeForRootSwitch, bridgeSnapshot, pipeNameFor } = await import('../../extension/src/mcpBridge');
    const disp = await startMcpBridge(ctx() as any);
    expect(disp, '旧根起桥').toBeTruthy();
    const oldPipe = pipeNameFor('D:/p');
    expect(bridgeSnapshot().pipe).toBe(oldPipe);
    // ① 移除第一颗文件夹（D:/p → D:/q）：桥换到新根的管，旧管退役
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/q'), name: 'q', index: 0 }] });
    await restartMcpBridgeForRootSwitch(ctx() as any);
    const snap = bridgeSnapshot();
    expect(snap.pipe, '桥换到新根的管').toBe(pipeNameFor('D:/q'));
    expect(snap.listening).toBe(true);
    // 旧管＝连不上（退役＝老管替新根回话那条路断）；新管＝握手应答
    await expect(new Promise<void>((res, rej) => {
      const s = net.connect(oldPipe);
      s.once('connect', () => { s.destroy(); rej(new Error('旧管还活着＝换根粘住')); });
      s.once('error', () => res());
    })).resolves.toBeUndefined();
    const pong = await new Promise<{ ok?: boolean }>((res, rej) => {
      const s = net.connect(String(snap.pipe));
      s.once('connect', () => { s.write(JSON.stringify({ id: 1, tool: 'sys.ping', args: {} }) + '\n'); });
      s.once('data', (d) => { s.destroy(); res(JSON.parse(String(d).split('\n')[0])); });
      s.once('error', rej);
      setTimeout(() => { s.destroy(); rej(new Error('新管不应答')); }, 3000);
    });
    expect(pong.ok, '新管 ping 照答').toBe(true);
    // ② 幂等：根没变再调＝空转（桥照听、skip 台不被自家探活 clobber）
    await restartMcpBridgeForRootSwitch(ctx() as any);
    expect(bridgeSnapshot().listening).toBe(true);
    expect(bridgeSnapshot().skipped, '幂等空转不许把自家管探成「双开让位」').toBeNull();
    // ③ 关闸根摘牌：换到契约 mcp 关的工程 ⇒ 门不开（⇔ 桌面 claim 闸重判）
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/r'), name: 'r', index: 0 }] });
    vscode.seedText('D:/r/.vv/api.json', JSON.stringify({ kind: 'vv-api-overlay', surfacesGlobal: { mcp: false } }));
    await restartMcpBridgeForRootSwitch(ctx() as any);
    expect(bridgeSnapshot().listening, '关闸根摘牌').toBe(false);
    expect(String(bridgeSnapshot().skipped)).toContain('契约 mcp 关');
  });
  it('E26 bindings 族根闸（2026-11-08·⇔ 桌面 api_rel/refuse_excluded_dirs 同码同域）：doc/dir 焊死工程内——旧形读面四颗读根外表、写面三颗写根外表（全漏界）＋dir 踩排除集造幽灵表；bindings.get 按 R192 同支退回根折（画布折叠⛔ 硬拒）', async () => {
    vscode.seedText('D:/p/.verilogviz.json', '{"circuits":[],"bindings":{"root-marker":"root.djs"}}\n');
    vscode.seedText('D:/other/.verilogviz.json', '{"circuits":[],"bindings":{"outside-marker":"evil.djs"}}\n');
    vscode.seedText('D:/p/sub/x.djs', '{"cells":[]}');
    // ① 写面三颗：'..' ⇒ BAD_ARGS，且根外一颗字节不动
    for (const [id, args] of [
      ['bindings.set', { dir: '../other', celltype: 'foo', part: 'foo.djs' }],
      ['bindings.complete', { doc: '../other/x.djs' }],
      ['bindings.materialize', { doc: '../other/x.djs' }],
    ] as const) {
      const r = await line({ id: 150, tool: id, args });
      expect(r.ok, `${id} 根外竟放行：${JSON.stringify(r).slice(0, 160)}`).toBe(false);
      expect(r.code, `${id} 的码`).toBe('BAD_ARGS');
    }
    expect(String(new TextDecoder().decode(vscode.state.files.get('/d:/other/.verilogviz.json')!)), '写面三颗过后根外表被改写').not.toContain('foo');
    // ② 读面三颗：'..' ⇒ BAD_ARGS（⇔ 桌面 api_rel）
    for (const [id, args] of [
      ['bindings.audit', { doc: '../other/x.djs' }],
      ['bindings.explain', { doc: '../other/x.djs', instance: 'foo' }],
      ['res.readBindingTables', { dir: '../other' }],
    ] as const) {
      const r = await line({ id: 151, tool: id, args });
      expect(r.ok, `${id} 根外竟放行`).toBe(false);
      expect(r.code, `${id} 的码`).toBe('BAD_ARGS');
    }
    // ③ bindings.get＝R192 同支退回根折（画布折叠⛔ 硬拒；根外表一个字⛔ 并进来——漏界面断）
    const g = await line({ id: 152, tool: 'bindings.get', args: { doc: '../other/x.djs' } });
    expect(g.ok, `bindings.get 该退回根折⛔ 硬拒：${JSON.stringify(g).slice(0, 160)}`).toBe(true);
    const merged = g.result?.bindings as Record<string, string>;
    expect(merged['root-marker'], '根表照折').toBe('root.djs');
    expect(merged['outside-marker'], '根外表⛔ 并进来（读面漏界断证）').toBeUndefined();
    // ④ bindings.set 的 dir 踩排除集 ⇒ BAD_REQUEST（⇔ 桌面 refuse_excluded_dirs——往扫描盲区造幽灵表）
    const ex = await line({ id: 153, tool: 'bindings.set', args: { dir: '.vv', celltype: 'foo', part: 'foo.djs' } });
    expect(ex.ok, 'dir 踩完整性集竟放行（R474 后拦的是 .git/.vv）').toBe(false);
    expect(ex.code).toBe('BAD_REQUEST');
    expect(vscode.state.files.has('/d:/p/node_modules/.verilogviz.json'), '拒了就不许落表').toBe(false);
    // ⑤ 正件不受伤：dir 根内子目录照写
    const ok = await line({ id: 154, tool: 'bindings.set', args: { dir: 'sub', celltype: 'foo', part: 'foo.djs' } });
    expect(ok.ok, `根内照写被误伤：${JSON.stringify(ok).slice(0, 160)}`).toBe(true);
    const written = JSON.parse(new TextDecoder().decode(vscode.state.files.get('/d:/p/sub/.verilogviz.json')!)) as { bindings: Record<string, string> };
    expect(String(written.bindings.foo), '值按层相对化落盘').toContain('foo.djs');
  });
  it('E27 预演与执行同源（2026-11-08「声称可用」普查）：describeTool 的运行期臂与执行闸同一颗算子——allowShell 关＝sys.exec 预演 blocked（旧形照报 ready）；工程外+ask 档＝needsApproval 翻真；灾难档＝blocked；工程内＝静表原样⛔ 误翻', async () => {
    // ② allowShell 关（缺省）⇒ sys.exec 预演 blocked（本套件缺省不挂 shell 工具，就地挂上）
    (await import('../../extension/src/toolsShell')).registerShellTools();
    const execOff = await line({ id: 160, tool: 'sys.describeTool', args: { tool: 'sys.exec' } });
    expect(execOff.result?.gates?.verdict, 'knob 关时预演⛔ 报 ready').toBe('blocked');
    expect(String((execOff.result?.gates?.blockers as string[] | undefined)?.[0] ?? ''), 'blocker 点名开关').toContain('allowShell');
    // ②′ 开 knob ⇒ ready（同臂放行）
    vscode.state.configValues['verilogViz.agent.allowShell'] = true;
    const execOn = await line({ id: 161, tool: 'sys.describeTool', args: { tool: 'sys.exec' } });
    expect(execOn.result?.gates?.verdict, 'knob 开＝预演 ready').toBe('ready');
    delete vscode.state.configValues['verilogViz.agent.allowShell'];
    // ③ 工程外+缺省 ask ⇒ needsApproval 翻真（静表 requiresApproval=false 看不见的那颗）
    const out = await line({ id: 162, tool: 'sys.describeTool', args: { tool: 'fs.delete', args: { uri: 'C:/tmp/x.v' } } });
    expect(out.result?.gates?.needsApproval, '工程外+ask＝要人点头').toBe(true);
    expect(out.result?.gates?.verdict, '能打打但要审批（⛔ blocked）').toBe('ready');
    // ③′ 工程内 ⇒ 静表原样（needsApproval false——静表那颗没漂）
    const inP = await line({ id: 163, tool: 'sys.describeTool', args: { tool: 'fs.delete', args: { uri: 'src/a.v' } } });
    expect(inP.result?.gates?.needsApproval, '工程内⛔ 误翻').toBe(false);
    expect(inP.result?.gates?.verdict).toBe('ready');
    // ③″ 灾难档（盘根）⇒ blocked（⇔ 执行面 assertNotDisaster）
    const dis = await line({ id: 164, tool: 'sys.describeTool', args: { tool: 'fs.delete', args: { uri: 'C:/' } } });
    expect(dis.result?.gates?.verdict, '灾难目标预演 blocked').toBe('blocked');
    expect(String((dis.result?.gates?.blockers as string[] | undefined)?.[0] ?? '')).toContain('灾难级');
  });
  it('E28 §四十五候选收编·扩展壳追平（⇔ 桌面 1c05b03 移交②③同码同句）：文件挡路点名第几段（⛔ HANDLER_ERROR 误归因「不是实参问题」）＋dir 整段是文件分脸＋bindings.set 空/空白 celltype BAD_ARGS', async () => {
    vscode.seedText('D:/p/a', 'module blocker; endmodule\n');   // a＝一颗**文件**
    // ②a name 中间段被文件挡（'a/b.v' 而 a 是文件）⇒ BAD_REQUEST 点名第 1 段
    const c = await line({ id: 170, tool: 'fs.createFile', args: { dir: 'D:/p', name: 'a/b.v' } });
    expect(c.ok, `撞段竟放行：${JSON.stringify(c).slice(0, 160)}`).toBe(false);
    expect(c.code, '撞段的码').toBe('BAD_REQUEST');
    expect(String(c.message), '要点名第几段').toContain('第 1 段「a」');
    expect(String(c.message)).toContain('在盘上是文件不是目录');
    // ②b dir 整段是文件 ⇒ BAD_REQUEST 分脸（⛔ 叠进「不在盘上」的 NOT_FOUND——照建夹指引跑还是撞墙）
    const d = await line({ id: 171, tool: 'fs.createFile', args: { dir: 'D:/p/a', name: 'x.v' } });
    expect(d.ok).toBe(false);
    expect(d.code, 'dir 是文件的码').toBe('BAD_REQUEST');
    expect(String(d.message), 'dir 是文件的分脸句（与桌面同句——含 ** 强调符）').toContain('在盘上是**文件**不是目录');
    // ②c dir 真不在 ⇒ NOT_FOUND 照旧（分脸⛔ 误并）
    const m = await line({ id: 172, tool: 'fs.createFile', args: { dir: 'D:/p/ghost', name: 'x.v' } });
    expect(m.ok).toBe(false);
    expect(m.code, 'dir 不在仍是 NOT_FOUND').toBe('NOT_FOUND');
    // ②d 正件对照：name 带未建子目录照建（扩展壳 schema 在册的隐式建夹形，§四十五-2 待拍板的分岔——⛔ 误伤）
    const ok2 = await line({ id: 173, tool: 'fs.createFile', args: { dir: 'D:/p', name: 'sub/new.v' } });
    expect(ok2.ok, `正件被误伤：${JSON.stringify(ok2).slice(0, 160)}`).toBe(true);
    // ③ 空/全空白 celltype ⇒ BAD_ARGS（两拒一颗表都不落）；正件与删键路⛔ 误伤
    const e1 = await line({ id: 174, tool: 'bindings.set', args: { celltype: '', part: 'foo.djs' } });
    expect(e1.ok).toBe(false);
    expect(e1.code, '空键的码').toBe('BAD_ARGS');
    const e2 = await line({ id: 175, tool: 'bindings.set', args: { celltype: '  ', part: 'foo.djs' } });
    expect(e2.code, '全空白键的码').toBe('BAD_ARGS');
    expect(vscode.state.files.has('/d:/p/.verilogviz.json'), '两拒一颗表都不落').toBe(false);
    const setOk = await line({ id: 176, tool: 'bindings.set', args: { celltype: 'foo', part: 'foo.djs' } });
    expect(setOk.ok, `正件设值被误伤：${JSON.stringify(setOk).slice(0, 160)}`).toBe(true);
    const del = await line({ id: 177, tool: 'bindings.set', args: { celltype: 'foo', part: '' } });   // 契约三态：part 空＝删（探针复核过 falsy→null→删键链）
    expect(del.ok, '空 part＝删键路照走').toBe(true);
    const table = JSON.parse(new TextDecoder().decode(vscode.state.files.get('/d:/p/.verilogviz.json')!)) as { bindings: Record<string, string> };
    expect(table.bindings.foo, '空 part 把键删了').toBeUndefined();
  });
  it('E29 H2+H3（⇔ 桌面 mcpserver.rs 同批同句）：compile.completeBindings hits 逐键形状闸（数字 ctx/name 含::/绝对 file＝BAD_ARGS 且表不动；合法 hit 照写）＋bindings.set celltype 多颗 ::＝BAD_ARGS（1 颗照收＝host::inst 合法用法）', async () => {
    vscode.seedText('D:/p/top.v', 'module top; adder a1(); endmodule\n');
    vscode.seedText('D:/p/adder.v', 'module adder; endmodule\n');
    const rootTable = '/d:/p/.verilogviz.json';
    // 根表可能还没建（三发坏 hit 都被拒＝零写盘），缺席＝空表——decode 只吃 BufferSource，⛔ 字符串兜底。
    const keys = (): string[] => {
      const raw = vscode.state.files.get(rootTable);
      const t = raw ? (JSON.parse(new TextDecoder().decode(raw)) as { bindings?: Record<string, string> }) : {};
      return Object.keys(t.bindings ?? {});
    };
    // H2 三张坏脸：数字 ctx（旧形 String() 消毒成 "42" ⇒ 幽灵键落表）、name 含 ::（三段键）、绝对 file
    const num = await line({ id: 180, tool: 'compile.completeBindings', args: { doc: 'top.v', hits: [{ ctx: 42, name: 'adder', file: 'adder.v' }] } });
    expect(num.ok, `数字 ctx 消毒落表＝H2 红脸：${JSON.stringify(num).slice(0, 160)}`).toBe(false);
    expect(num.code).toBe('BAD_ARGS');
    const sep = await line({ id: 181, tool: 'compile.completeBindings', args: { doc: 'top.v', hits: [{ ctx: 'top.v', name: 'a::b', file: 'adder.v' }] } });
    expect(sep.ok, `name 含 :: 三段键落表＝H3 同族红脸：${JSON.stringify(sep).slice(0, 160)}`).toBe(false);
    expect(sep.code).toBe('BAD_ARGS');
    const abs = await line({ id: 182, tool: 'compile.completeBindings', args: { doc: 'top.v', hits: [{ ctx: 'top.v', name: 'adder', file: 'C:/evil.v' }] } });
    expect(abs.ok, `绝对 file 照收＝红脸：${JSON.stringify(abs).slice(0, 160)}`).toBe(false);
    expect(abs.code).toBe('BAD_ARGS');
    expect(keys(), '三发坏 hits 一颗键都没落').toEqual([]);
    // H2 正件：合法 hit 照写（闸⛔ 误伤——预取重放那支的真实形状）
    const ok = await line({ id: 183, tool: 'compile.completeBindings', args: { doc: 'top.v', hits: [{ ctx: 'top.v', name: 'adder', file: 'adder.v' }] } });
    expect(ok.ok, `合法 hit 被闸误伤：${JSON.stringify(ok).slice(0, 160)}`).toBe(true);
    expect(keys()).toContain('top.v::adder');
    // H3：celltype ≥2 颗 ::＝BAD_ARGS；1 颗（host::inst）照收
    const bad = await line({ id: 184, tool: 'bindings.set', args: { celltype: 'a::b::c', part: 'adder.v' } });
    expect(bad.ok, `三段键竟放行：${JSON.stringify(bad).slice(0, 160)}`).toBe(false);
    expect(bad.code).toBe('BAD_ARGS');
    const one = await line({ id: 185, tool: 'bindings.set', args: { celltype: 'host.djs::inst', part: 'adder.v' } });
    expect(one.ok, `1 颗 :: 被误伤（host::inst 是合法用法）：${JSON.stringify(one).slice(0, 160)}`).toBe(true);
    expect(keys()).toContain('host.djs::inst');
    expect(keys()).not.toContain('a::b::c');
  });
  it('E17 createFolder 段级 trim 行为（⫦桌面整串 trim＝台账移交第 7 件）：name「 a / b 」⇒扩展壳落 a/b（段空白裁掉）；桌面 sanitize_single_name 只整串 trim⇒落「a / b」——同一实参两壳两棵树（尾空格目录在 Windows 是脏物）', async () => {
    const r = await line({ id: 94, tool: 'fs.createFolder', args: { dir: 'D:/p', name: ' a / b ' } });
    expect(r.ok, `建目录没走通：${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    const uri = String(r.result?.uri ?? '').replace(/\\/g, '/');
    expect(uri, '段空白没被裁＝落「a / b」（桌面现形；移交第 7 件方向＝桌面补段级 trim）').toContain('/a/b');
    expect(uri, '段首尾空白落进目录名＝裁漏了（「a 」尾空格目录在 Windows 是脏物）').not.toMatch(/\/a \/|\/ b/);
  });
  it('E18 完整性集闸（R474 收窄·桌面 refuse_excluded_dirs 镜像）：写面只拦 .git/.vv；node_modules/dist/target/其余点开头**放行**——用户令「资源管理器不屏蔽文件」；扫描排除⛔ 等于写面权限）；旧形直建＝同实参两壳两下落', async () => {
    // ① createFolder 建「dist」本体＝拒（with_tail：末段也是目录）
    const f = await line({ id: 95, tool: 'fs.createFolder', args: { dir: 'D:/p', name: 'dist' } });
    expect(f.ok, `R474：建 dist/ 该放行（依赖目录开放）：${JSON.stringify(f).slice(0, 160)}`).toBe(true);
    // ② createFile 中间段撞（缺省 dir＝根，name 带子路径）
    const v = await line({ id: 96, tool: 'fs.createFile', args: { name: 'node_modules/x.v' } });
    expect(v.ok, `R474：node_modules/x.v 该放行（旧形＝.github/ci.yml 连编辑器都打不开的正根）：${JSON.stringify(v).slice(0, 160)}`).toBe(true);
    // ③ 点开头目录（isExcludedDirName 的 startsWith('.') 臂）
    const d = await line({ id: 97, tool: 'fs.createFolder', args: { dir: 'D:/p', name: '.git/hooks' } });
    expect(d.ok, '.git 下建竟放行（完整性集照拦）').toBe(false);
    expect(d.code).toBe('BAD_REQUEST');
    expect(String(d.message), '文案换新话术（完整性目录）').toContain('完整性目录');
    const dv = await line({ id: 197, tool: 'fs.createFolder', args: { dir: 'D:/p', name: '.vv/evil' } });
    expect(dv.ok, '.vv 下建竟放行（回退网失守）').toBe(false);
    expect(dv.code).toBe('BAD_REQUEST');
    // ④ createFile 尾段撞不死：补完后缀的末段⫦排除名（'dist'⇒dist.v 照建——桌面同臂，闸的是目录名⛔ 是文件名）
    const ok = await line({ id: 98, tool: 'fs.createFile', args: { name: 'dist.v' } });
    expect(ok.ok, `dist.v 该照建（尾段带后缀⫦排除名）：${JSON.stringify(ok).slice(0, 160)}`).toBe(true);
    // ⑤ 正常树内路径照建（闸没误伤）
    const ok2 = await line({ id: 99, tool: 'fs.createFolder', args: { dir: 'D:/p', name: 'tb/units' } });
    expect(ok2.ok, `正常子路径被误伤：${JSON.stringify(ok2).slice(0, 160)}`).toBe(true);
  });
  it('E19 完整性集闸补齐五臂（R474·E18 同族·桌面 refuse_excluded_dirs 全臂镜像）：rename/move/delete/duplicateFile/duplicateFolder 撞 .git/.vv＝BAD_REQUEST——在盲区里改/移/删/拷＝幽灵档第二制造机', async () => {
    vscode.seedText('D:/p/src/a.v', 'module a; endmodule\n');
    // ① rename：把目录改名成「dist」＝新名闸（旧路径与新名两头查，桌面 L1617-1618 同臂）
    const r1 = await line({ id: 101, tool: 'fs.rename', args: { uri: 'src', newName: 'dist' } });
    expect(r1.ok, `R474：改名成 dist 该放行（依赖目录开放）：${JSON.stringify(r1).slice(0, 160)}`).toBe(true);
    vscode.seedText('D:/p/src/a.v', 'module a; endmodule\n');   // ① 真把 src 搬走了——补种续用（旧案靠拒不动保 src）
    const r1b = await line({ id: 201, tool: 'fs.rename', args: { uri: 'dist', newName: '.vv' } });
    expect(r1b.ok, '改名成 .vv 竟放行（完整性顶替）').toBe(false);
    expect(r1b.code).toBe('BAD_REQUEST');
    // ② rename：旧路径就在盲区里（dist/x.v 改名＝在盲区里动）
    vscode.seedText('D:/p/dist/x.v', 'module x; endmodule\n');
    const r2 = await line({ id: 102, tool: 'fs.rename', args: { uri: 'dist/x.v', newName: 'y.v' } });
    expect(r2.ok, `R474：dist 里改名该放行：${JSON.stringify(r2).slice(0, 160)}`).toBe(true);
    const r2b = await line({ id: 202, tool: 'fs.rename', args: { uri: '.git/HEAD', newName: 'y.v' } });
    expect(r2b.ok, '.git 里改名竟放行（仓库损坏面）').toBe(false);
    expect(r2b.code).toBe('BAD_REQUEST');
    // ③ move：落进 dist/（落入侧闸；移出侧同臂）
    const r3 = await line({ id: 103, tool: 'fs.move', args: { src: 'src/a.v', destDir: 'dist' } });
    expect(r3.ok, `R474：move 落进 dist/ 该放行（扫描盲区归清单语义，不归权限）：${JSON.stringify(r3).slice(0, 160)}`).toBe(true);
    const r3b = await line({ id: 203, tool: 'fs.move', args: { src: 'src/a.v', destDir: '.vv' } });
    expect(r3b.ok, 'move 落进 .vv 竟放行（审计账被掺假）').toBe(false);
    expect(r3b.code).toBe('BAD_REQUEST');
    // ④ delete：删盲区里的档（approvalWhen 闸在读盘前面＝连在场性都⛔ 泄漏）
    vscode.seedText('D:/p/node_modules/pkg/x.v', 'module x; endmodule\n');
    const r4 = await line({ id: 104, tool: 'fs.delete', args: { uri: 'node_modules/pkg/x.v' } });
    expect(r4.ok, `R474：删依赖目录档该放行：${JSON.stringify(r4).slice(0, 160)}`).toBe(true);
    const r4b = await line({ id: 204, tool: 'fs.delete', args: { uri: '.git/config' } });
    expect(r4b.ok, '删 .git 里的档竟放行').toBe(false);
    expect(r4b.code, '完整性拦的码').toBe('BAD_REQUEST');
    // ⑤ duplicateFile / ⑥ duplicateFolder：依赖目录放行（R474）＋完整性集照拦
    vscode.seedText('D:/p/target/x.v', 'module t; endmodule\n');
    const r5 = await line({ id: 105, tool: 'fs.duplicateFile', args: { uri: 'target/x.v' } });
    expect(r5.ok, `R474：target 里拷档该放行：${JSON.stringify(r5).slice(0, 160)}`).toBe(true);
    vscode.seedText('D:/p/.git/config', '[core]\n');
    const r5c = await line({ id: 206, tool: 'fs.duplicateFile', args: { uri: '.git/config' } });
    expect(r5c.ok, '.git 里拷档竟放行（仓库损坏面）').toBe(false);
    expect(r5c.code).toBe('BAD_REQUEST');
    vscode.seedText('D:/p/dist/pkg/m.v', 'module p; endmodule\n');
    const r6 = await line({ id: 106, tool: 'fs.duplicateFolder', args: { uri: 'dist/pkg' } });
    expect(r6.ok, `R474：dist 里拷目录该放行：${JSON.stringify(r6).slice(0, 160)}`).toBe(true);
    const r6b = await line({ id: 207, tool: 'fs.duplicateFolder', args: { uri: '.vv' } });
    expect(r6b.ok, '拷 .vv 整棵竟放行（回退网被复制）').toBe(false);
    expect(r6b.code).toBe('BAD_REQUEST');
    // ⑦ 正件：工程源码树内照动（闸没误伤）——③ 放行后真搬走了 src/a.v，补种续用
    vscode.seedText('D:/p/src/a.v', 'module a; endmodule\n');
    const ok = await line({ id: 107, tool: 'fs.rename', args: { uri: 'src/a.v', newName: 'b.v' } });
    expect(ok.ok, `树内改名被误伤：${JSON.stringify(ok).slice(0, 160)}`).toBe(true);
  });
  it('E19b 完整性集闸第六臂（R474·⑧ 两壳同批补再收口）：fs.import 落进 .git/.vv＝BAD_REQUEST 一颗不拷；依赖目录放行（用户令不屏蔽）', async () => {
    vscode.seedText('D:/p/in/distok/old.v', 'module old; endmodule\n');
    vscode.seedText('C:/tmp/ext.v', 'module ext; endmodule\n');
    // ① destDir 就是排除名（with_tail＝落点本身是目录，桌面 refuse_excluded_dirs(.., true) 同臂）
    const f = await line({ id: 108, tool: 'fs.import', args: { destDir: 'node_modules', sources: ['C:/tmp/ext.v'] } });
    expect(f.ok, `R474：导进 node_modules 该放行：${JSON.stringify(f).slice(0, 160)}`).toBe(true);
    expect(vscode.state.files.has('/d:/p/node_modules/ext.v'), '放行就该落一颗').toBe(true);
    const f2 = await line({ id: 208, tool: 'fs.import', args: { destDir: '.vv', sources: ['C:/tmp/ext.v'] } });
    expect(f2.ok, '导进 .vv 竟放行（回退网掺假）').toBe(false);
    expect(f2.code).toBe('BAD_REQUEST');
    // ② 中间段撞
    const m = await line({ id: 109, tool: 'fs.import', args: { destDir: 'in/dist', sources: ['C:/tmp/ext.v'] } });
    expect(m.ok, `R474：中间段 dist 该放行：${JSON.stringify(m).slice(0, 160)}`).toBe(true);
    // ③ 整段相等判：「distok」照进（闸⛔ 按 substring 误伤）
    const okd = await line({ id: 110, tool: 'fs.import', args: { destDir: 'in/distok', sources: ['C:/tmp/ext.v'] } });
    expect(okd.ok, `树内「distok」被误伤：${JSON.stringify(okd).slice(0, 160)}`).toBe(true);
    expect(vscode.state.files.has('/d:/p/in/distok/ext.v')).toBe(true);
  });
  it('E19c roles 段随迁（⑨ 契约层统一·桌面 roles_follow_rename/roles_forget 同语义）：rename 同层换键／move 跨层搬表（源侧空段摘除）／delete 摘键——旧形扩展壳把 roles 当透传袋，改名后条目留旧名＝两壳两种表', async () => {
    const readMeta = (p: string) => JSON.parse(new TextDecoder().decode(vscode.state.files.get(p)!));
    vscode.seedText('D:/p/.verilogviz.json', '{"roles":{"a.djs":"circuit","keep.djs":"part"}}\n');
    vscode.seedText('D:/p/a.djs', '{"cells":[]}');
    vscode.seedText('D:/p/keep.djs', '{"cells":[]}');
    vscode.seedText('D:/p/sub/x.v', 'module x; endmodule\n');   // 给 move 一颗真目录
    // ① rename（同层）：a.djs→b.djs，键跟档走、别键不碰
    const r = await line({ id: 120, tool: 'fs.rename', args: { uri: 'a.djs', newName: 'b.djs' } });
    expect(r.ok, `改名没走通：${JSON.stringify(r).slice(0, 160)}`).toBe(true);
    expect(readMeta('/d:/p/.verilogviz.json').roles, 'roles 键要跟档走（⛔ 留旧名孤儿）').toEqual({ 'keep.djs': 'part', 'b.djs': 'circuit' });
    // ② move（跨层）：b.djs→sub/，源表摘键（段不空＝留住）、目的层表建段添键
    const m = await line({ id: 121, tool: 'fs.move', args: { src: 'b.djs', destDir: 'sub' } });
    expect(m.ok, `移动没走通：${JSON.stringify(m).slice(0, 160)}`).toBe(true);
    expect(readMeta('/d:/p/.verilogviz.json').roles, '源侧摘键后段不空＝段留住').toEqual({ 'keep.djs': 'part' });
    expect(readMeta('/d:/p/sub/.verilogviz.json').roles, '跨层＝条目搬进目的层表（纪律④建段正当）').toEqual({ 'b.djs': 'circuit' });
    // ③ delete：sub/b.djs 没了，它的角色条目是孤儿⇒摘；摘空＝整段摘除（⛔ 留 roles:{}）
    const d = await line({ id: 122, tool: 'fs.delete', args: { uri: 'sub/b.djs' } });
    expect(d.ok, `删除没走通：${JSON.stringify(d).slice(0, 160)}`).toBe(true);
    expect(readMeta('/d:/p/sub/.verilogviz.json'), '摘空＝整段摘除').toEqual({});
    // ④ no-op 纪律：改名一颗没有 roles 条目的档＝表一颗不动（⛔ 凭空添段）
    vscode.seedText('D:/p/plain.djs', '{"cells":[]}');
    const n = await line({ id: 123, tool: 'fs.rename', args: { uri: 'plain.djs', newName: 'plain2.djs' } });
    expect(n.ok).toBe(true);
    expect(readMeta('/d:/p/.verilogviz.json').roles, '没条目的档改名＝段一颗不动').toEqual({ 'keep.djs': 'part' });
  });
  it('E20 在场与形态下落（桌面 fs 写族存在判镜像真修）：不在盘上＝NOT_FOUND 如实说（旧形三族全是谎：rename/move 念「目标占用」、delete/duplicate 折 HANDLER_ERROR＝R187 顶缸）；duplicate 拿错形态＝BAD_REQUEST 指路对家', async () => {
    // ① rename 缺源 ⇒ NOT_FOUND（旧形 BAD_REQUEST 念「新名为空/重名/占用」＝谎报原因）
    const r1 = await line({ id: 111, tool: 'fs.rename', args: { uri: 'ghost.v', newName: 'g2.v' } });
    expect(r1.ok).toBe(false);
    expect(r1.code, 'rename 缺源的下落').toBe('NOT_FOUND');
    expect(String(r1.message)).toContain('不在盘上');
    // ② move 缺源 ⇒ NOT_FOUND（旧形同上谎报族）
    const r2 = await line({ id: 112, tool: 'fs.move', args: { src: 'ghost.v', destDir: 'src' } });
    expect(r2.code, 'move 缺源的下落').toBe('NOT_FOUND');
    // ③ move 的 destDir 缺 ⇒ NOT_FOUND 指路建夹（桌面 L2060 同臂）
    vscode.seedText('D:/p/src/a.v', 'module a; endmodule\n');
    const r3 = await line({ id: 113, tool: 'fs.move', args: { src: 'src/a.v', destDir: 'ghost-dir' } });
    expect(r3.code, 'destDir 不在＝NOT_FOUND').toBe('NOT_FOUND');
    expect(String(r3.message)).toContain('fs.createFolder');
    // ④ delete 缺 ⇒ NOT_FOUND（旧形 fs.delete 裸抛折 HANDLER_ERROR＝把「不在盘上」说成「工具炸了」）
    const r4 = await line({ id: 114, tool: 'fs.delete', args: { uri: 'ghost.v' } });
    expect(r4.code, 'delete 缺源的下落').toBe('NOT_FOUND');
    // ⑤ duplicateFile：缺源 ⇒ NOT_FOUND；拿目录 ⇒ BAD_REQUEST 指路 duplicateFolder
    const r5 = await line({ id: 115, tool: 'fs.duplicateFile', args: { uri: 'ghost.v' } });
    expect(r5.code).toBe('NOT_FOUND');
    const r6 = await line({ id: 116, tool: 'fs.duplicateFile', args: { uri: 'src' } });
    expect(r6.ok).toBe(false);
    expect(r6.code, '拿目录找 duplicateFile＝BAD_REQUEST 指路对家').toBe('BAD_REQUEST');
    expect(String(r6.message)).toContain('fs.duplicateFolder');
    // ⑥ duplicateFolder：缺源 ⇒ NOT_FOUND；拿文件 ⇒ BAD_REQUEST 指路 duplicateFile
    const r7 = await line({ id: 117, tool: 'fs.duplicateFolder', args: { uri: 'ghost-dir' } });
    expect(r7.code).toBe('NOT_FOUND');
    const r8 = await line({ id: 118, tool: 'fs.duplicateFolder', args: { uri: 'src/a.v' } });
    expect(r8.code).toBe('BAD_REQUEST');
    expect(String(r8.message)).toContain('fs.duplicateFile');
    // ⑦ 正件：a.v 照拷（闸没误伤）
    const ok = await line({ id: 119, tool: 'fs.duplicateFile', args: { uri: 'src/a.v' } });
    expect(ok.ok, `正件被误伤：${JSON.stringify(ok).slice(0, 160)}`).toBe(true);
    // ⑧ 权限不足与「不在盘上」同脸（两壳同形**登记**：桌面 `Path::exists()` 对一切 IO 错含 EPERM 交 false——
    //   扩展壳 stat 的 catch 全折同码＝同一张脸。想分「不存在⫦读不动」＝双壳同批的事，单边分＝新分岔）
    vscode.seedText('D:/p/locked.v', 'module l; endmodule\n');
    vscode.state.failStats = ['locked.v'];   // stat 那发被桩按 NoPermissions 挡（failReads 只管 readFile——stat 是另一条路）
    const r9 = await line({ id: 120, tool: 'fs.rename', args: { uri: 'locked.v', newName: 'l2.v' } });
    expect(r9.ok).toBe(false);
    expect(r9.code, 'EPERM 与不存在同脸（两壳同形登记，⛔ 单边分）').toBe('NOT_FOUND');
    expect(String(r9.message)).toContain('不在盘上');
  });
  it('E21 开户判定只判一次（反向自证扫查收获⑤·「工程开户须重启」的行为钉）：中途造 .vv/ 本轮⛔ 开账——缓存被摘＝承诺静默破', async () => {
    const { auditToolCall, flushAudit, auditChannelState } = await import('../../extension/src/apiAudit');
    // 无 .vv 起步：记一笔⇒静默（未开户），判定结果进缓存
    auditToolCall(ctx() as never, { ref: 'sys.ping', subject: 'agent', verdict: 'auto', ms: 0.1, args: {}, traceId: 'e21aa001' });
    await new Promise((r) => setTimeout(r, 10));
    await flushAudit(ctx() as never);
    expect((await auditChannelState(ctx() as never)).ready, '无 .vv 而 ready=true＝开户状态在撒谎').toBe(false);
    // 中途造 .vv/：缓存若在＝本轮照静默（「开户须重启」）；缓存被摘（每调重判）＝当场开账＝承诺破
    vscode.seedText('D:/p/.vv/keep.txt', 'x');
    auditToolCall(ctx() as never, { ref: 'sys.ping', subject: 'agent', verdict: 'auto', ms: 0.1, args: {}, traceId: 'e21aa002' });
    await new Promise((r) => setTimeout(r, 10));
    await flushAudit(ctx() as never);
    expect((await auditChannelState(ctx() as never)).ready, '中途造 .vv 竟当场开账＝「开户须重启」承诺破（只判一次的缓存被摘）').toBe(false);
    expect([...vscode.state.files.keys()].filter((k) => k.includes('trace-')).length, '未开户而落了账').toBe(0);
  });
});

describe('R267／#184：发进包里的那颗桥，对"读不懂的一行"必须说话（旧形＝catch{continue}・客户端干等到自己的超时）', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');
  type Row = { id: number | null; result?: unknown; error?: { code: number; message: string } };

  /** 真起进程、真走 stdio：这几颗路径都碰⛔ 到命名管（ping／坏行都在管子内回答），所以⛔ 摆假宿主。
   *  ⚠ `stderrHas`＝本档自己踩过的一颗 race：回包到齐那一拍就读 stderr，人读那条日志还在管道里飞⇒快机器绿・慢机器红
   *   （把尺的坏读成产品的坏）。同一颗 fd 的写按序到⇒等到标志串＝等到了它之前写的一切；等不到就超时、让断言响。 */
  async function feed(lines: string[], want: number, budgetMs = 8000, stderrHas?: string): Promise<{ rows: Row[]; stderr: string }> {
    const project = path.resolve(os.tmpdir(), 'vv-r267-bridge-parse-proj');
    fs.mkdirSync(project, { recursive: true });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Row[] = [];
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c: string) => { stderr += c; });
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line) as Row);
        }
        if (rows.length >= want) res();
      });
    });
    const settled = new Promise<void>((res) => {
      let waited = 0;
      const tick = () => {
        if (stderr.includes(String(stderrHas)) || waited >= budgetMs) res();
        else { waited += 20; setTimeout(tick, 20); }
      };
      tick();
    });
    try {
      child.stdin.write(lines.join('\n') + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, budgetMs))]);   // 有界等满（名册 490/492）
      if (stderrHas) await Promise.race([settled, new Promise((res) => setTimeout(res, budgetMs))]);
      return { rows, stderr };
    } finally {
      child.kill();
    }
  }

  it('坏 JSON 一颗 -32700・畸形 Request 一颗 -32600・随后那颗 ping 照回（一颗坏行⛔ 掀翻连接）', async () => {
    const { rows, stderr } = await feed([
      '{"jsonrpc":"2.0","id":11,"method":"tools/call",',   // 半截 JSON＝解析⛔ 出来
      '{"jsonrpc":"2.0","id":12}',                          // 解析得出・缺 method＝⛔ 一颗 Request
      '{"jsonrpc":"2.0","id":13,"method":"ping"}',
    ], 3, 8000, '丢弃一行');
    expect(rows.length, `该有 3 颗回包，现读 ${rows.length} 颗；stderr=${stderr.slice(0, 200)}`).toBe(3);
    expect(rows[0].error?.code, '解析⛔ 出来那颗要按 JSON-RPC §5 报 -32700（旧形：静默丢＝客户端干等）').toBe(-32700);
    expect(rows[0].id, '那颗 id 认不出来⇒交回 null，⛔ 猜一颗').toBeNull();
    expect(rows[0].error?.message).toContain('一行一枪');
    expect(rows[1].error?.code, '"读得懂但⛔ 是 Request"那颗要报 -32600').toBe(-32600);
    expect(rows[1].id, '那颗 id 认得出来，要照原样还它').toBe(12);
    expect(rows[2].result, '坏行之后那一枪照答＝连接还活着').toEqual({});
    expect(stderr, '人读的那条日志要说一句丢弃了').toContain('丢弃一行');
    expect(stderr.includes('tools/call'), '日志⛔ 许回显原文（"账本⛔ 记原值"那一族：日志也是账）').toBe(false);
  }, 20000);

  it('通知那颗照旧静默（⛔ 把 -32600 顺手发给一颗 notification・也别把连接当坏了）', async () => {
    const { rows } = await feed([
      '{"jsonrpc":"2.0","method":"notifications/initialized"}',
      '{"jsonrpc":"2.0","id":21,"method":"ping"}',
    ], 1);
    expect(rows.map((r) => r.id), '那颗通知⛔ 该有回包，随后那颗 ping 该有').toEqual([21]);
  }, 20000);
});

describe('R268／#184：同一张"非法输入"名册，三颗 agent 入口各吃一遍（名册＝shared/agentEntryFailures.json）', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');
  const FX = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'agentEntryFailures.json'), 'utf8')) as {
    layers: Record<string, { vocabulary: Array<string | number> }>;
    entries: Record<string, { layer: string; consumer: string; ruler: string }>;
    classes: Array<{ id: string; lines: Record<string, string> }>;
    expects: Record<string, Record<string, Record<string, unknown>>>;
  };
  const lineOf = (cls: string, layer: string): string => FX.classes.find((c) => c.id === cls)?.lines[layer] ?? '';

  it('①名册自己先站得住：每颗类两层都有行・每颗入口都被点到・码只准吃自己那层的词表', () => {
    for (const c of FX.classes) {
      for (const layer of Object.keys(FX.layers)) expect(c.lines[layer], `类 ${c.id} 缺 ${layer} 那一行`).toBeTruthy();
    }
    const touched = new Set<string>();
    for (const [cls, rows] of Object.entries(FX.expects)) {
      expect(FX.classes.some((c) => c.id === cls), `名册点了颗没登记的类：${cls}`).toBe(true);
      for (const [entry, want] of Object.entries(rows)) {
        const e = FX.entries[entry];
        expect(e, `名册点了颗不存在的入口：${entry}`).toBeTruthy();
        touched.add(entry);
        if (want.skip !== undefined) {
          expect(String(want.skip).trim().length, `${cls}·${entry}：skip 要写 why（死豁免＝偷偷放宽）`).toBeGreaterThan(4);
          continue;
        }
        expect(FX.layers[e!.layer].vocabulary, `${cls}·${entry}：码 ${JSON.stringify(want.code)} 不在 ${e!.layer} 的词表里（两副词表是分层而⛔ 分岔）`).toContain(want.code);
      }
    }
    for (const entry of Object.keys(FX.entries)) expect(touched.has(entry), `入口 ${entry} 一颗案子也没被点到（在册⛔ 可达）`).toBe(true);
    expect(Object.keys(FX.entries).length, '三颗 agent 入口都要在册（少了那颗＝这一族又回到散格）').toBeGreaterThanOrEqual(3);
  });

  it('②扩展壳那颗入口逐案吃表（假宿主直调 handleMcpLine，⛔ 起进程）', async () => {
    let ran = 0;
    for (const [cls, rows] of Object.entries(FX.expects)) {
      const want = rows.mcpBridge;
      if (!want || want.skip !== undefined) continue;
      const out = await line(lineOf(cls, 'envelope'));
      expect(out.ok, `${cls}·ok`).toBe(want.ok);
      expect(out.code, `${cls}·桌面/壳同一类非法输入交的码`).toBe(want.code);
      expect(out.id ?? null, `${cls}·那颗 id 要照原样还，认不出才交 null`).toBe(want.id ?? null);
      if (want.hint === true) expect(out.hint, `${cls}·协议错要顺带说怎么修（⛔ 让调用方猜）`).toBeTruthy();
      if (want.traceId === true) expect(out.traceId, `${cls}·协议错也要带得回账的那串`).toBeTruthy();
      ran++;
    }
    expect(ran, '这颗入口一颗案子都没跑＝这一维在尺外空转').toBeGreaterThan(0);
  });

  it('③发进包里那颗桥逐案吃表（真起进程・一次喂完・尾上一枪 ping 证明连接还活着）', () => {
    const wanted: Array<{ cls: string; want: Record<string, unknown> }> = [];
    const feed: string[] = [];
    for (const [cls, rows] of Object.entries(FX.expects)) {
      const want = rows.mcpBridgeShipped;
      if (!want) continue;
      feed.push(lineOf(cls, 'mcp-jsonrpc'));
      if (want.noReply !== true) wanted.push({ cls, want });
    }
    feed.push(JSON.stringify({ jsonrpc: '2.0', id: 9999, method: 'ping' }));
    const project = path.resolve(os.tmpdir(), 'vv-r268-bridge-roster');
    fs.mkdirSync(project, { recursive: true });
    const r = spawnSync(process.execPath, [BRIDGE, '--project', project], {
      input: feed.join('\n') + '\n', encoding: 'utf8', timeout: 15000,
    });
    const got: Array<{ id: number | null; result?: unknown; error?: { code: number; message: string } }> =
      String(r.stdout || '').split('\n').filter(Boolean).map((s) => JSON.parse(s));
    expect(got[got.length - 1]?.id, `尾上一枪 ping ⛔ 回＝那颗入口死了；stdout=${String(r.stdout).slice(0, 240)}`).toBe(9999);
    const replies = got.slice(0, got.length - 1);
    expect(replies.length, `回包颗数与名册里点了名的案子不等（静默丢回包＝旧形那颗病）：${JSON.stringify(replies.map((x) => x.id))}`).toBe(wanted.length);
    wanted.forEach(({ cls, want }, i) => {
      const row = replies[i];
      expect(row?.error?.code, `${cls}·JSON-RPC 数值码`).toBe(want.code);
      expect(row?.id ?? null, `${cls}·那颗 id`).toBe(want.id ?? null);
      if (want.messageHas) expect(row?.error?.message, `${cls}·句子要教怎么修`).toContain(String(want.messageHas));
    });
    expect(wanted.length, '这颗入口一颗案子都没跑＝这一维在尺外空转').toBeGreaterThan(0);
  });
});

describe('D2／D3（2026-11-04 扩展 MCP 面审计）：下游断连形态与客户端消失，桥都必须有干净收场', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');
  type Row = { id: number | null; result?: unknown; error?: { code: number; message: string } };

  /** 起真桥进程连到 project 那颗假宿主管，喂 lines，有界收 want 颗回包后交回（名册 490/492 口径）。 */
  async function runBridge(project: string, lines: string[], want: number, budgetMs = 9000) {
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Row[] = [];
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c: string) => { stderr += c; });
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line) as Row);
        }
        if (rows.length >= want) res();
      });
    });
    try {
      child.stdin.write(lines.join('\n') + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, budgetMs))]);
      return { rows, stderr, child };
    } finally {
      child.kill();
    }
  }

  it('D2：下游写半行（无 \\n）即断连 → 那一枪 -32603 带残帧字节数结算（旧形＝Promise 永久悬挂），桥活着照答 ping', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-d2-bridge-partial-proj');
    const PARTIAL = '{"id":1,"ok":true,"result":{"x":';   // 半颗 JSON 残帧，⛔ 换行
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥读完就 destroy＝必然 ECONNRESET，⛔ 掀翻 worker */ });
      sock.on('data', () => {
        sock.write(PARTIAL);
        setTimeout(() => sock.destroy(), 30);
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    try {
      // sys.listTools 那一枪也吃同一副半行脸（catch 兜底继续）＋tools/call 本体一枪＝同一缺陷打两回
      const { rows } = await runBridge(project, [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fs.rename', arguments: { uri: 'a.v', newName: 'b.v' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
      ], 2);
      expect(rows.length, `半行断连那枪要有回包（旧形：永久悬挂＝观察窗零回包），现读 ${rows.length} 颗`).toBe(2);
      expect(rows[0].error?.code, '半行断连要按 -32603 结算那一枪').toBe(-32603);
      expect(rows[0].error?.message, '拒话要含残帧字节数').toContain(`${Buffer.byteLength(PARTIAL)} 字节残帧`);
      expect(rows[0].error?.message, '残帧⛔ 试解析这句纪律要在').toContain('残帧不试解析');
      expect(rows[1], '一颗断连⛔ 掀翻桥：随后 ping 照答').toMatchObject({ id: 2, result: {} });
    } finally {
      server.close();
    }
  }, 20000);

  it('D3：客户端中途消失（stdout 断＋stdin EOF，一枪在途）→ 桥干净 exit(0)（旧形＝未捕获 EPIPE 崩成 1）', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-d3-bridge-epipe-proj');
    // 假宿主：sys.listTools 照答（元数据先到位），tools/call 本体压 400ms 才回＝客户端消失时那一枪还在途
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥掐线＝必然 ECONNRESET */ });
      sock.on('data', (d) => {
        let msg: { id: number; tool: string };
        try { msg = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        const answer = () => sock.write(JSON.stringify({ id: msg.id, ok: true, result: msg.tool === 'sys.listTools' ? { tools: [] } : { echoed: true } }) + '\n');
        if (msg.tool === 'sys.listTools') answer(); else setTimeout(answer, 400);
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c: string) => { stderr += c; });
    child.stdout.resume();   // 读端先挂着（⛔ 背压），150ms 后毁掉＝客户端消失
    const exited = new Promise<{ code: number | null; signal: string | null }>((res) => {
      child.once('exit', (code, signal) => res({ code, signal }));
    });
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'any.thing', arguments: {} } }) + '\n');
      await new Promise((r) => setTimeout(r, 150));   // 枪已在途（假宿主 400ms 才回），此刻客户端消失
      child.stdout.destroy();
      child.stdin.end();
      const { code } = await Promise.race([exited, new Promise<{ code: null }>((res) => setTimeout(() => res({ code: null }), 6000))]);
      expect(code, '客户端消失＝桥该干净 exit(0)（MCP 惯例）；旧形是未捕获 EPIPE 崩成 1').toBe(0);
      expect(stderr, 'stderr 不许再有未捕获异常的堆栈').not.toContain("Unhandled 'error' event");
      expect(stderr).not.toContain('EPIPE');
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);
});

describe('D4／D5（2026-11-04 审计）：元数据缓存自愈与拒单 hint 透传', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');
  type Row = { id: number; result?: { tools?: Array<{ name: string }>; content?: Array<{ text: string }>; isError?: boolean }; error?: { code: number; message: string } };

  it('D4：SURFACE_DENIED／NOT_APPROVED ⇒ 缓存 invalidate——下游清单变更后 tools/list 真刷新（T20 实锤面）', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-d4-bridge-cache-proj');
    const card = (id: string) => ({ id, title: id, description: `卡片${id}`, perm: 'write', sideEffects: 'disk', requiresApproval: false, returns: '{}', surfaces: ['mcp'], schema: { type: 'object', properties: {} } });
    const ALL = ['fs.a', 'fs.b', 'fs.c'];
    let listCalls = 0;
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥掐线＝必然 ECONNRESET */ });
      sock.on('data', (d) => {
        let msg: { id: number; tool: string };
        try { msg = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        if (msg.tool === 'sys.listTools') {
          listCalls++;   // 清单渐变：第 N 次问回 N 颗（缓存若固化＝永远停在第一帧）
          sock.write(JSON.stringify({ id: msg.id, ok: true, result: { tools: ALL.slice(0, listCalls).map(card) } }) + '\n');
        } else {
          const code = msg.tool === 'fs.a' ? 'SURFACE_DENIED' : 'NOT_APPROVED';
          sock.write(JSON.stringify({ id: msg.id, ok: false, code, message: `mock 拒 ${msg.tool}`, traceId: 't-d4' }) + '\n');
        }
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Row[] = [];
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line) as Row);
        }
        if (rows.length >= 6) res();
      });
    });
    try {
      child.stdin.write([
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),                                     // → 1 颗（listCalls=1）
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),                                     // → 缓存照报 1 颗（⛔ 再问）
        JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'fs.a', arguments: {} } }),   // → SURFACE_DENIED ⇒ invalidate
        JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/list' }),                                     // → 重拉＝2 颗
        JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'fs.b', arguments: {} } }),   // → NOT_APPROVED ⇒ invalidate
        JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/list' }),                                     // → 重拉＝3 颗
      ].join('\n') + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      expect(rows.length, `6 枪该有 6 颗回包，现读 ${rows.length}`).toBe(6);
      expect(rows[0].result?.tools?.map((t) => t.name), '首发清单').toEqual(['fs.a']);
      expect(rows[1].result?.tools?.map((t) => t.name), '缓存生效基线：没拒单时⛔ 白拉').toEqual(['fs.a']);
      expect(rows[2].result?.isError, 'SURFACE_DENIED 那一枪照实回拒').toBe(true);
      expect(rows[3].result?.tools?.map((t) => t.name), 'SURFACE_DENIED 后 tools/list 必须重拉（T20：下游变了桥照报旧账）').toEqual(['fs.a', 'fs.b']);
      expect(rows[4].result?.isError, 'NOT_APPROVED 那一枪照实回拒').toBe(true);
      expect(rows[5].result?.tools?.map((t) => t.name), 'NOT_APPROVED 后 tools/list 同样重拉').toEqual(['fs.a', 'fs.b', 'fs.c']);
      expect(listCalls, '缓存固化＝只拉过一次；自愈后每次拒单后重拉').toBe(3);
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);

  it('D5：下游拒单信封里的 hint 必须拼到 agent 读的那段 text（错误契约 v2"去哪修"不许丢在桥上）', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-d5-bridge-hint-proj');
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥掐线＝必然 ECONNRESET */ });
      sock.on('data', (d) => {
        let msg: { id: number; tool: string };
        try { msg = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        if (msg.tool === 'sys.listTools') { sock.write(JSON.stringify({ id: msg.id, ok: true, result: { tools: [] } }) + '\n'); return; }
        sock.write(JSON.stringify({ id: msg.id, ok: false, code: 'NOT_GRANTED', message: '档案未授权', traceId: 't-d5', hint: '改 .vv/api.grants.json 把 agent 加进白名单' }) + '\n');
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Row[] = [];
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line) as Row);
        }
        if (rows.length >= 1) res();
      });
    });
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fs.delete', arguments: { uri: 'x.v' } } }) + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      const text = rows[0]?.result?.content?.[0]?.text ?? '';
      expect(rows[0]?.result?.isError, '拒单那一枪 isError').toBe(true);
      expect(text, 'code/message/traceId 老三样照在').toContain('[NOT_GRANTED] 档案未授权（traceId=t-d5）');
      expect(text, 'hint 丢在桥这侧＝agent 被拒了不知道下一步打哪颗（D5 缺陷本体）').toContain('改 .vv/api.grants.json 把 agent 加进白名单');
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);
});

describe('D6／D8（2026-11-04 审计）：协议收束与文案', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');
  type Row = { id: number | null; result?: { content?: Array<{ text: string }> }; error?: { code: number; message: string } };

  it('D6：无 id 的 tools/call 按 -32600 拒且⛔ 执行；name 非字符串按 -32602 拒（⛔ 把 "undefined" 送下游）', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-d6-bridge-proto-proj');
    const forwarded: string[] = [];
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥掐线＝必然 ECONNRESET */ });
      sock.on('data', (d) => {
        let msg: { id: number; tool: string };
        try { msg = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        forwarded.push(msg.tool);
        if (msg.tool === 'sys.listTools') { sock.write(JSON.stringify({ id: msg.id, ok: true, result: { tools: [] } }) + '\n'); return; }
        sock.write(JSON.stringify({ id: msg.id, ok: true, result: { tool: msg.tool } }) + '\n');
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Row[] = [];
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line) as Row);
        }
        if (rows.length >= 4) res();
      });
    });
    try {
      child.stdin.write([
        JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'fs.delete', arguments: { uri: 'x.v' } } }),   // 无 id ⇒ -32600 且⛔ 执行
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 123, arguments: {} } }),              // name 非字符串 ⇒ -32602
        JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call' }),                                                    // 缺 params ⇒ -32602
        JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'echo.ok', arguments: { text: 'hi' } } }),   // 对照：正常枪照走
      ].join('\n') + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      expect(rows.length, `4 枪该有 4 颗回包，现读 ${rows.length}`).toBe(4);
      expect(rows[0].error?.code, '无 id 的 tools/call＝信封残缺的 Request，按 §5 拒').toBe(-32600);
      expect(rows[0].id, 'id 无法归属 ⇒ id:null').toBeNull();
      expect(rows[0].error?.message).toContain('没执行');
      expect(rows[1].error?.code, 'name=123 不许 String() 成 "123" 送下游').toBe(-32602);
      expect(rows[2].error?.code, '缺 params 不许折成 "undefined" 送下游').toBe(-32602);
      expect(rows[3].result?.content?.[0]?.text, '对照枪：正常 name 照走下游').toContain('echo.ok');
      expect(forwarded.filter((t) => t !== 'sys.listTools'), '三颗坏枪一颗都不许到下游（P12 实锤：旧形真执行了 notify-call）').toEqual(['echo.ok']);
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);

  it('D8：亚秒超时按毫秒报（⛔ 再回「超时（0s）」）；serverInfo.version 随 package.json（⛔ 硬编码 0.1.0 漂移）', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-d8-bridge-ms-proj');
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* 桥掐线＝必然 ECONNRESET */ });
      sock.on('data', (d) => {
        let msg: { id: number; tool: string };
        try { msg = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        if (msg.tool === 'sys.listTools') {
          // 契约旋钮 timeoutMs=300（B1 格那颗挂死枪的形状）；echo.hang 永不回包
          sock.write(JSON.stringify({ id: msg.id, ok: true, result: { tools: [
            { id: 'echo.hang', title: '挂死', description: '永不回包', perm: 'read', sideEffects: 'none', requiresApproval: false, returns: '{}', surfaces: ['mcp'], timeoutMs: 300, schema: { type: 'object', properties: {} } },
          ] } }) + '\n');
          return;
        }
        /* echo.hang：零回包＝挂死 */
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Array<{ id: number; result?: { serverInfo?: { version?: string } }; error?: { code: number; message: string } }> = [];
    let outBuf = '';
    const t0 = Date.now();
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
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
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo.hang', arguments: {} } }) + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      expect(rows.length, `两颗回包（initialize＋超时拒），现读 ${rows.length}`).toBe(2);
      const wantVer = (JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
      expect(rows[0].result?.serverInfo?.version, 'serverInfo.version 必须现读 package.json（硬编码＝漂移源）').toBe(wantVer);
      expect(rows[1].error?.code).toBe(-32603);
      expect(rows[1].error?.message, '亚秒超时要按毫秒报').toContain('300ms');
      expect(rows[1].error?.message, '「超时（0s）」那句实录文案不许再现（report2 B1）').not.toContain('（0s）');
      const waited = Date.now() - t0;
      expect(waited, '300ms 的窗得真等（报 ms 但秒拒＝另一张假脸）').toBeGreaterThanOrEqual(250);
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);
});

describe('N1（2026-11-04）：tools/list 的 MCP annotations 从契约折（保守映射，⛔ 虚假安全感）', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');

  it('对账：mcp 面逐颗断言映射结果（契约正本 ⇔ 桥的 annotationsFor 同一颗尺）', () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { annotationsFor, DESTRUCTIVE_TOOLS } = req(BRIDGE) as {
      annotationsFor: (t: Record<string, unknown>) => Record<string, boolean>;
      DESTRUCTIVE_TOOLS: Set<string>;
    };
    const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')) as {
      tools: Record<string, { perm?: string; sideEffects?: string; idempotent?: boolean; surfaces?: string[] }>;
    };
    const mcpTools = Object.entries(contract.tools).filter(([, t]) => (t.surfaces || []).includes('mcp'));
    expect(mcpTools.length, 'mcp 面名册颗数漂移（对账基线 58＝39＋N4 fs.appendTextFile＋N5 host.getConfig＋N2 res.searchProject＋第一梯队 15/15 graph.read＋P0-2 块A graph.cone＋块C graph.loops＋块B graph.paths＋P1-1a graph.drc＋P1-2a graph.hierarchy＋P1-2b graph.impact＋P1-3 graph.timingShape＋P2-2 graph.cdc＋#13 P3-a user.installTool/user.runTool＋P3-b user.listTools/rollbackTool/uninstallTool（mcp 面——发布闸 H1 翻面：F1/F2 已收）＋R488 graph.expr（两壳同臂：exprReply×graph_expr_reply）＋R489 circuits.patchCell（两壳同臂：patchCellCore×circuits_patch_core——设计稿 §5 属性级回写）＋R492 sys.reloadHost（两壳同臂：restartExtensionHost×app.restart()——§8.4-1 宿主重启，每枪一张 HITL 卡）＋R493 sys.runTests（两壳同臂：pnpm test/cargo test 白名单——§8.4-2 测试窄门，每枪一张 HITL 卡）＋R496 fs.copyPath/fs.revealInOS（ui→mcp 升面批：剪贴板写＋explorer 亮颗——两壳同臂）＋R502 sim.toggle/step/reset/speed/wave/inputs（A1 画布仿真控制族——两壳同臂：宿主广播 push＋canvas_ack 回执等待表（5000ms 帽 TOOL_TIMEOUT）×扩展 pushToActiveCanvas＋canvasAck.ts）＋R503 host.listSnapshots/host.restoreSnapshot（A7 前半刀·全刀翻案：快照读面＋R327 回写逃生门——读面免卡、restore 每枪 HITL，两壳同臂）＋R504 host.openDoc/host.jumpToSource（A4 导航批：L4 文件桥开档＋反向导航跳源——只读零副作用免审批，两壳同臂）＋R505 host.setConfig（A6 设置写升 agent 面：update_config_at 同颗本体，config-write，每枪一张 HITL 卡，两壳同臂）＋R506 host.initProject（A8 工程初始化：init_project_at 幂等建 .vv 骨架两件（project.json＋.gitignore 模板）——零参免审批（fs.createFile 先例），回 {created, kept}（根相对名），mcp-only，两壳同臂）＋R507 circuits.editGraph/circuits.undoEdit（33 号档 §2 A3 整图编辑：手术批＋按号盖回——editGraphCore×circuits_edit_core/undoEditCore×circuits_undo_edit_core 两壳同臂，撤销台账 .vv/undo-edit/<batchId>/<rel> 单槽，每枪一张 HITL 卡）＋R568 sim.snapshot/sim.setInputs/sim.readWave（#48 AI 编译图→沙盒往返・二次分析：沙盒观察三颗——两壳同臂 sim_observation_tool，强制 canvas:sandbox＋api_rel 路径校验，回包走 canvas_ack 等待表 5000ms 帽 TOOL_TIMEOUT；snapshot 交运行态＋IO＋网表值、setInputs 整批校验引脚→0/1 映射、readWave 交波形通道＋采样；process 档免审批，只作用沙盒活动文档）＋#124 host.readSource（桌面 MCP 读面：复用画布 RPC 同一实现体，两壳同读 top.v 回 {name,content}）').toBe(80);
    expect([...DESTRUCTIVE_TOOLS].sort(), '破坏名册漂移').toEqual(['fs.delete', 'fs.move', 'fs.writeTextFile', 'sys.exec']);
    for (const [id, t] of mcpTools) {
      const a = annotationsFor({ id, ...t });
      expect(!!a.readOnlyHint, `${id} readOnlyHint 与 perm/sideEffects 分家`).toBe(t.perm === 'read' && t.sideEffects === 'none');
      expect(!!a.destructiveHint, `${id} destructiveHint 越出名册（虚假安全感／谎报破坏）`).toBe(DESTRUCTIVE_TOOLS.has(id));
      expect(!!a.idempotentHint, `${id} idempotentHint 与契约 idempotent 分家`).toBe(t.idempotent === true);
      expect(!!a.openWorldHint, `${id} openWorldHint 只许 sys.exec 一颗`).toBe(id === 'sys.exec');
      // 标了 readOnly 又标 destructive＝自相矛盾的卡，⛔ 发出
      expect(!(a.readOnlyHint && a.destructiveHint), `${id} 同时标只读与破坏＝自相矛盾`).toBe(true);
    }
  });

  it('端到端：真桥进程 tools/list 回包逐颗带 annotations（假宿主卡片→agent 手里同形）', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-n1-bridge-annot-proj');
    const cards = [
      { id: 'res.getX', title: '只读', description: '甲', perm: 'read', sideEffects: 'none', requiresApproval: false, idempotent: true, returns: '{}', surfaces: ['mcp'], schema: { type: 'object', properties: {} } },
      { id: 'fs.delete', title: '删除', description: '乙', perm: 'file-write', sideEffects: 'file-write', requiresApproval: true, returns: '{}', surfaces: ['mcp'], schema: { type: 'object', properties: {} } },
    ];
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* */ });
      sock.on('data', (d) => {
        try {
          const m = JSON.parse(String(d).split('\n')[0]) as { id: number };
          sock.write(JSON.stringify({ id: m.id, ok: true, result: { tools: cards } }) + '\n');
        } catch { /* */ }
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rows: Array<{ id: number; result?: { tools?: Array<{ name: string; annotations?: Record<string, boolean> }> } }> = [];
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line));
        }
        if (rows.length >= 1) res();
      });
    });
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      const tools = rows[0]?.result?.tools ?? [];
      const byName = new Map(tools.map((t) => [t.name, t.annotations ?? {}]));
      expect(byName.get('res.getX'), '只读幂等那颗的三标').toEqual({ readOnlyHint: true, idempotentHint: true });
      expect(byName.get('fs.delete'), '破坏那颗只标 destructive（requiresApproval 是另一维，⛔ 混进 annotations）').toEqual({ destructiveHint: true });
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);
});

describe('N3（2026-11-04）：notifications/cancelled 最小取消——断等待⛔ 撤销执行', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');

  it('cancelled 命中在途枪 → 立即回 -32800（文案说清"放弃等待⛔ 撤销执行"）＋同 id 零双回＋桥不死', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-n3-bridge-cancel-proj');
    // 2026-11-08 同形病收口（方子就是 N3② 那颗）：旧形「写枪后固定睡 150ms 再取消」——机器吃紧时
    // shot/cancel 两写在 stdin 黏成**同一 chunk**，桥的 stdin 循环 chunk 内逐行 await 串行 ⇒ 慢枪
    // 整趟跑完才轮到取消，rows[0] 变成功回包（压力复现：与 spawn 重型套件并跑 3 红/4 跑，单跑常绿）。
    // 抓药同②：锚全钉**服务端实收**——下游收到 echo.slow＝枪已在途登记的铁证，此刻再发 cancel
    // （必然落在后面的 chunk 里）＝与客户端时序彻底解耦。就绪等同②：stderr「桥起在」才算数。
    let sawShot: () => void = () => { /* */ };
    const shotSeen = new Promise<void>((res) => { sawShot = res; });
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* */ });
      sock.on('data', (d) => {
        let m: { id: number; tool: string };
        try { m = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        if (m.tool === 'sys.listTools') { sock.write(JSON.stringify({ id: m.id, ok: true, result: { tools: [] } }) + '\n'); return; }
        sawShot();   // 下游实收 echo.slow＝在途铁证
        setTimeout(() => { if (!sock.destroyed) sock.write(JSON.stringify({ id: m.id, ok: true, result: { late: true } }) + '\n'); }, 600);   // echo.slow：600ms 才回
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    let errBuf = '';
    const bridgeUp = new Promise<void>((res) => {
      child.stderr.on('data', (c: Buffer) => { errBuf += String(c); if (errBuf.includes('桥起在')) res(); });
    });
    const rows: Array<{ id: number | null; error?: { code: number; message: string }; result?: unknown }> = [];
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line));
        }
        if (rows.length >= 2) res();
      });
    });
    try {
      await bridgeUp;
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo.slow', arguments: {} } }) + '\n');
      await shotSeen;   // 枪已在途（假宿主 600ms 才回），此刻取消它——锚在服务端实收，⛔ 固定睡眠
      const t0 = Date.now();
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }) + '\n');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 99 } }) + '\n');   // 不存在的 id＝应静默
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }) + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      expect(rows.length, `应回 2 颗（-32800＋ping；requestId=99 那颗静默），现读 ${rows.length}`).toBe(2);
      expect(rows[0].id).toBe(1);
      expect(rows[0].error?.code, '被截胡的枪按 -32800 结算').toBe(-32800);
      expect(rows[0].error?.message, '文案必须说清"放弃等待⛔ 撤销执行，副作用可能已落"').toContain('放弃等待');
      expect(rows[0].error?.message).toContain('⛔ 是撤销执行');
      expect(rows[0].error?.message).toContain('副作用');
      const ms = Date.now() - t0;
      expect(ms, '截胡后应**立即**回（⛔ 等到下游 600ms 那一拍）').toBeLessThan(500);
      expect(rows.filter((r) => r.id === 1).length, `同一 id 只许回一颗（截胡枪⛔ 双回）：${JSON.stringify(rows)}`).toBe(1);
      expect(rows[1], '取消一颗⛔ 掀翻桥：ping 照答').toMatchObject({ id: 2, result: {} });
      // 下游那颗 600ms 的迟到回包到不了客户端（管已断）——再等一拍确认零回包
      const n2 = rows.length;
      await new Promise((r) => setTimeout(r, 700));
      expect(rows.length, '截胡后下游迟到回包不许再冒到客户端').toBe(n2);
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);

  it('cancelled 先于登记（fetchToolMeta 拉清单的前置窗口）→ 立碑截胡回 -32800，⛔ 静默漏取', async () => {
    const req = createRequire(path.join(ROOT, 'noop.js'));
    const { pipeNameFor } = req(BRIDGE) as { pipeNameFor: (p: string) => string };
    const project = path.resolve(os.tmpdir(), 'vv-n3-bridge-tomb-proj');
    // 窗的锚在**服务端**：假宿主收到 sys.listTools 那一刻＝桥已进 fetchToolMeta 窗口（400ms 延迟保证窗还开着）。
    // 盯这一刻再发 cancel＝与客户端时序彻底解耦（并行跑全套件时，桥子进程的 data 事件可能被负载拖过 100ms——
    // 从 spawn/就绪起算的所有客户端窗口都是纸糊的，只有服务端这一收据是真的）。
    let sawListTools: () => void = () => { /* */ };
    const listToolsSeen = new Promise<void>((res) => { sawListTools = res; });
    const server = net.createServer((sock) => {
      sock.on('error', () => { /* */ });
      sock.on('data', (d) => {
        let m: { id: number; tool: string };
        try { m = JSON.parse(String(d).split('\n')[0]); } catch { return; }
        if (m.tool === 'sys.listTools') { sawListTools(); setTimeout(() => { if (!sock.destroyed) sock.write(JSON.stringify({ id: m.id, ok: true, result: { tools: [] } }) + '\n'); }, 400); return; }   // 清单压 400ms＝窗口
        setTimeout(() => { if (!sock.destroyed) sock.write(JSON.stringify({ id: m.id, ok: true, result: { late: true } }) + '\n'); }, 600);
      });
    });
    await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(pipeNameFor(project), () => res()); });
    const child = spawn(process.execPath, [BRIDGE, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
    // 就绪等（2026-11-06 实锤的假红）：子进程冷启动（node＋杀软扫盘）稳定落在 100–150ms，若从 spawn 起算
    // 那 100ms 窗，shot/cancel/ping 三行会并进**同一 chunk**——而桥的 stdin 循环是 chunk 内逐行 await 串行、
    // chunk 间才并发 ⇒ cancel 排到 shot 跑完（600ms 假宿主）才处理，立碑路径根本没被演到＝测了个寂寞还报红。
    // 先等 stderr 那句「桥起在」＝stdin 监听已挂、事件循环空闲，此后的 100ms 窗量的才是真窗口。
    // （N3① 的 150ms 窗撞的是下游 600ms 而非登记窗口，今天稳过；同形病若哪天咬它也照这颗抓药。）
    let errBuf = '';
    const bridgeUp = new Promise<void>((res) => {
      child.stderr.on('data', (c: Buffer) => { errBuf += String(c); if (errBuf.includes('桥起在')) res(); });
    });
    const rows: Array<{ id: number | null; error?: { code: number; message: string }; result?: unknown }> = [];
    let outBuf = '';
    const got = new Promise<void>((res) => {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        outBuf += chunk;
        let nl = -1;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (line) rows.push(JSON.parse(line));
        }
        if (rows.length >= 2) res();
      });
    });
    try {
      await bridgeUp;
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo.slow', arguments: {} } }) + '\n');
      await listToolsSeen;   // 清单还没回（400ms 窗）＝枪未登记，cancelled 此刻到＝必在窗内（与客户端时序解耦）
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }) + '\n');
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }) + '\n');
      await Promise.race([got, new Promise((res) => setTimeout(res, 9000))]);
      expect(rows.length, `立碑截胡＋ping＝2 颗，现读 ${rows.length}`).toBe(2);
      // ⚠ 顺序不假设：ping 在第二 chunk 里立刻结算，-32800 要等清单回来、登记那一刻才发
      const shot = rows.find((r) => r.id === 1);
      expect(shot?.error?.code, '先到先碑，⛔ 静默漏取（漏取＝枪照跑，取消白说）').toBe(-32800);
      expect(rows.filter((r) => r.id === 1).length, '同 id 零双回').toBe(1);
      expect(rows.find((r) => r.id === 2)).toMatchObject({ id: 2, result: {} });
    } finally {
      child.kill();
      server.close();
    }
  }, 20000);
});

describe('D9（2026-11-04 审计）：双开让位必须落账；占管不答挑战＝疑似假冒醒目告警', () => {
  async function startOwnBridge() {
    delete process.env.VV_MCP;
    const { startMcpBridge } = await import('../../extension/src/mcpBridge');
    return startMcpBridge(ctx() as any);
  }
  const snap = async () => (await import('../../extension/src/mcpBridge')).bridgeSnapshot();
  const auditRows = async () => {
    await new Promise((r) => setTimeout(r, 5));
    const { flushAudit } = await import('../../extension/src/apiAudit');
    await flushAudit(ctx() as any);
    const key = [...vscode.state.files.keys()].find((k) => k.includes('trace-'));
    if (!key) return [] as Array<Record<string, unknown>>;
    return new TextDecoder().decode(vscode.state.files.get(key)!).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  };

  it('alien：管道被占且握手不应答 → 让位＋skipped 明说疑似假冒＋stderr ⚠＋审计 error 行', async () => {
    vscode.seedText('D:/p/.vv/keep.txt', 'x');
    const { pipeNameFor } = await import('../../extension/src/mcpBridge');
    const blocker = net.createServer((sock) => { sock.on('error', () => { /* */ }); sock.on('data', () => { /* 占管不答 */ }); });
    await new Promise<void>((res, rej) => { blocker.once('error', rej); blocker.listen(pipeNameFor('D:/p'), () => res()); });
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      const disp = await startOwnBridge();
      expect(disp, '被占管时不许硬起').toBeUndefined();
      expect(String((await snap()).skipped), '让位原因要说出「疑似假冒」而非普通双开').toContain('疑似假冒');
      const errOut = stderrSpy.mock.calls.map((c) => String(c[0])).join('');
      expect(errOut, 'stderr 要有那行醒目告警').toContain('疑似假冒');
      expect(errOut).toContain('让位');
      const rows = await auditRows();
      const alien = rows.find((r) => String(r.note ?? '').includes('疑似假冒'));
      expect(alien, '告警必须落审计账（事后可查），⛔ 只飘一行 stderr').toBeTruthy();
      expect(alien!.verdict).toBe('error');
    } finally {
      stderrSpy.mockRestore();
      blocker.close();
    }
  });

  it('alive：占管且应答合法桥信封（正常双开）→ 让位＋审计 auto 让位行，⛔ 告警', async () => {
    vscode.seedText('D:/p/.vv/keep.txt', 'x');
    const { pipeNameFor } = await import('../../extension/src/mcpBridge');
    const blocker = net.createServer((sock) => {
      sock.on('error', () => { /* */ });
      sock.on('data', (d) => {
        try {
          const m = JSON.parse(String(d).split('\n')[0]) as { id: number };
          sock.write(JSON.stringify({ id: m.id, ok: true, result: { pong: true } }) + '\n');
        } catch { /* 烂行不答 */ }
      });
    });
    await new Promise<void>((res, rej) => { blocker.once('error', rej); blocker.listen(pipeNameFor('D:/p'), () => res()); });
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      const disp = await startOwnBridge();
      expect(disp).toBeUndefined();
      expect(String((await snap()).skipped)).toContain('双开让位');
      const errOut = stderrSpy.mock.calls.map((c) => String(c[0])).join('');
      expect(errOut, '正常双开⛔ 喊假冒（告警疲劳）').not.toContain('疑似假冒');
      const rows = await auditRows();
      const pass = rows.find((r) => String(r.note ?? '').includes('正常双开'));
      expect(pass, '正常双开的让位也要落一行账（旧形零痕迹＝「这窗怎么没桥」靠猜）').toBeTruthy();
      expect(pass!.verdict).toBe('auto');
    } finally {
      stderrSpy.mockRestore();
      blocker.close();
    }
  });

  it('dead：管道无人占 → 正常起桥（listening＋pipe 落账）', async () => {
    const disp = await startOwnBridge();
    try {
      expect(disp, '无占管却起不来').toBeTruthy();
      const s = await snap();
      expect(s.listening).toBe(true);
      expect(String(s.pipe)).toContain('vv-mcp-');
    } finally {
      disp?.dispose();
    }
  });
});

describe('R269／#185：发进包里那颗桥的**入站**分帧＝攒字节到换行才解码・一行有帽（旧形＝`setEncoding` 每块各解一次＋⛔ 帽）', () => {
  const BRIDGE = path.join(ROOT, 'mcp', 'mcp-server.cjs');
  const req = createRequire(path.join(ROOT, 'noop.js'));
  const { takeInbound, MAX_LINE } = req(BRIDGE) as {
    takeInbound: (s: { pending: Buffer }, c: Buffer) => { lines: string[]; overs: number; stalled: boolean };
    MAX_LINE: number;
  };
  const CJK = '模块甲：中文正文——测试';

  it('① 切点逐颗试：分两块喂必须拼回原文・同一张表上旧形（每块各 `toString`）必坏＝夹具资格自证', () => {
    const payload = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', note: CJK }) + '\n', 'utf8');
    let offsets = 0;
    let badNew = 0;
    let badOld = 0;
    for (let k = 1; k < payload.byteLength; k++) {
      offsets++;
      const st = { pending: Buffer.alloc(0) };
      const a = takeInbound(st, payload.subarray(0, k));
      const b = takeInbound(st, payload.subarray(k));
      const got = a.lines.concat(b.lines);
      if (got.length !== 1 || (JSON.parse(got[0]) as { note?: string }).note !== CJK) badNew++;
      // 旧形＝`process.stdin.setEncoding('utf8')` 的语义：每来一块各解一次再拼字符串
      const oldText = payload.subarray(0, k).toString('utf8') + payload.subarray(k).toString('utf8');
      try { if ((JSON.parse(oldText.trim()) as { note?: string }).note !== CJK) badOld++; } catch { badOld++; }
    }
    expect(offsets, '切点颗数为 0＝这张表什么都没试').toBeGreaterThan(20);
    expect(badNew, `攒字节那条路还有 ${badNew} 个切点拼不回原文`).toBe(0);
    expect(badOld, '旧形在这张切点表上⛔ 会坏＝夹具没资格当正件，这把尺聋了（名册 411）').toBeGreaterThan(0);
  });

  it('② 一行有帽：整行越帽＝overs 报一颗（⛔ 静默丢）・没换行攒越缓冲帽＝stalled 且缓冲清（⛔ 一路涨）', () => {
    const r1 = takeInbound({ pending: Buffer.alloc(0) }, Buffer.concat([Buffer.from('{"a":"'), Buffer.alloc(MAX_LINE + 1, 0x78), Buffer.from('"}\n')]));
    expect(r1.lines.length, '越帽那一行⛔ 被当成一行喂给协议层').toBe(0);
    expect(r1.overs, '越帽那一颗必须有下落（#185 的坏本体＝旧形既⛔ 帽、又⛔ 回话）').toBe(1);
    const st = { pending: Buffer.alloc(0) };
    const r2 = takeInbound(st, Buffer.alloc(MAX_LINE * 2 + 1, 0x79));
    expect([r2.stalled, r2.lines.length], '没换行的巨物越了缓冲帽要说话，且⛔ 同时交出行').toEqual([true, 0]);
    expect(st.pending.byteLength, '越帽后缓冲必须清掉＝那颗发进包里的 helper ⛔ 一路涨内存').toBe(0);
    expect(takeInbound(st, Buffer.from('{"jsonrpc":"2.0","id":9,"method":"ping"}\n')).lines.length, '清完缓冲下一行照收＝连接活得下来').toBe(1);
  });

  it('③ 真进程：超帽那一行回 -32600・尾上一枪 ping 照回（旧形＝一路攒而客户端干等到自己的超时）', () => {
    const project = path.resolve(os.tmpdir(), 'vv-r269-bridge-cap');
    fs.mkdirSync(project, { recursive: true });
    const over = JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'fs.writeTextFile', arguments: { path: 'a.djs', content: 'x'.repeat(MAX_LINE + 64) } } });
    const r = spawnSync(process.execPath, [BRIDGE, '--project', project], {
      input: over + '\n' + JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }) + '\n',
      encoding: 'utf8', timeout: 20000, maxBuffer: 64 * 1024 * 1024,
    });
    const rows = String(r.stdout || '').split('\n').filter(Boolean).map((s) => JSON.parse(s) as { id: number | null; result?: unknown; error?: { code: number; message: string } });
    expect(rows.length, `超帽那一行也要有回包（现读 ${rows.length} 颗；stderr=${String(r.stderr).slice(0, 200)}）`).toBe(2);
    expect(rows[0].error?.code, '整行越帽＝按 JSON-RPC 报 -32600（与两壳那句 BAD_REQUEST 同一层意思）').toBe(-32600);
    expect(String(rows[0].error?.message), '那句帽话要说得出帽是多少').toContain('单行超');
    expect(rows[1].id, '越帽之后下一枪照答＝一颗坏行⛔ 掀翻连接').toBe(8);
  }, 30000);
});

describe('MCP 桥·无换行巨物（RT-13 扩展壳同族收口：回拒单＋连接照活，⛔ 静默掐线）', () => {
  it('① 巨物进丢弃模：见到 \\n 回诚实拒单＋下一枪照答（旧形掐线无回包＝客挂等回包）', async () => {
    const { makeMcpConnHandler } = await import('../../extension/src/mcpBridge');
    const { MAX_LINE } = await import('../../shared/lineFraming');
    const writes: string[] = [];
    const handler = makeMcpConnHandler(ctx() as any, (s) => writes.push(s));
    handler(Buffer.alloc(MAX_LINE * 2 + 10, 0x78));          // 无换行巨物越两倍帽＝进丢弃模
    expect(writes.length, '巨物还没完＝整拍丢（⛔ 回包⛔ 掐线——客户端还在写）').toBe(0);
    handler(Buffer.from('\n'));                                 // 巨物终结
    expect(writes.length, '见到 \\n＝当场回拒单（桌面 RT-13 同族）').toBe(1);
    const rej = JSON.parse(writes[0]) as { ok: boolean; code: string; message: string };
    expect([rej.ok, rej.code]).toEqual([false, 'BAD_REQUEST']);
    expect(rej.message).toContain('无换行巨物');
    expect(rej.message).toContain('连接照活');
    // 连接照活：正常一枪照打照回
    handler(Buffer.from(JSON.stringify({ id: 9, tool: 'sys.ping', args: {} }) + '\n'));
    for (let i = 0; i < 100 && writes.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    expect(writes.length, '拒单后正常一枪要有回包（连接照活那句不是空话）').toBe(2);
    const pong = JSON.parse(writes[1]) as { id: number; ok: boolean };
    expect([pong.id, pong.ok]).toEqual([9, true]);
  });

  it('② 巨物终结与正常一枪同一拍：拒单在前、尾巴照派（⛔ 连尾巴一起丢）', async () => {
    const { makeMcpConnHandler } = await import('../../extension/src/mcpBridge');
    const { MAX_LINE } = await import('../../shared/lineFraming');
    const writes: string[] = [];
    const handler = makeMcpConnHandler(ctx() as any, (s) => writes.push(s));
    handler(Buffer.alloc(MAX_LINE * 2 + 8, 0x79));             // 进丢弃模
    handler(Buffer.concat([Buffer.from('\n'), Buffer.from(JSON.stringify({ id: 3, tool: 'sys.ping', args: {} }) + '\n')]));   // 终结＋尾巴同拍
    for (let i = 0; i < 100 && writes.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    expect(writes.length, '同拍：拒单＋尾巴的回包都要有').toBe(2);
    expect((JSON.parse(writes[0]) as { code: string }).code).toBe('BAD_REQUEST');
    expect([(JSON.parse(writes[1]) as { id: number }).id, (JSON.parse(writes[1]) as { ok: boolean }).ok]).toEqual([3, true]);
  });

  it('③ 连着第二颗巨物：尾巴又越帽＝回丢弃模（⛔ 出模假活把第二颗当正常行喂）', async () => {
    const { makeMcpConnHandler } = await import('../../extension/src/mcpBridge');
    const { MAX_LINE } = await import('../../shared/lineFraming');
    const writes: string[] = [];
    const handler = makeMcpConnHandler(ctx() as any, (s) => writes.push(s));
    handler(Buffer.alloc(MAX_LINE * 2 + 6, 0x7a));             // 第一颗进丢弃模
    handler(Buffer.from('\n'));                                 // 第一颗终结 ⇒ 拒单＋出模
    expect(writes.length).toBe(1);
    handler(Buffer.alloc(MAX_LINE * 2 + 6, 0x7a));             // 第二颗（无 \\n）越帽＝回丢弃模
    handler(Buffer.from('\n'));                                 // 第二颗终结 ⇒ 第二颗拒单
    expect(writes.length, '两颗巨物各吃一颗拒单（⛔ 第二颗混进正常流）').toBe(2);
    expect((JSON.parse(writes[1]) as { code: string }).code).toBe('BAD_REQUEST');
  });

  it('④ 有换行的单行超帽照旧逐行拒（既有臂回归钉：词面与「无换行巨物」分得开）', async () => {
    const { makeMcpConnHandler } = await import('../../extension/src/mcpBridge');
    const { MAX_LINE } = await import('../../shared/lineFraming');
    const writes: string[] = [];
    const handler = makeMcpConnHandler(ctx() as any, (s) => writes.push(s));
    handler(Buffer.from('{"id":1,"tool":"sys.ping","args":{"pad":"' + 'x'.repeat(MAX_LINE + 8) + '"}}\n'));
    expect(writes.length).toBe(1);
    const rej = JSON.parse(writes[0]) as { ok: boolean; code: string; message: string };
    expect([rej.ok, rej.code]).toEqual([false, 'BAD_REQUEST']);
    expect(rej.message).toContain('单行超');
    expect(rej.message).not.toContain('无换行巨物');   // 两种下落两句话（有换行＝单行帽；无换行＝丢弃模）
  });
});
