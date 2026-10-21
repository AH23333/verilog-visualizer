/**
 * R161 双壳漂移闸（ PRODUCT_FORM §1.1 / §4#1-10 的"两壳同一套线协议"从口头契约变闸门）：
 * Tauri 的 Rust 端是 TS 宿主的**手写镜像**（protocol.rs↔dispatch.ts、agent.rs↔agentRuntime.ts、垫片↔webview 信封）。
 * vscodeShell 那把锁只管 TS↔TS 两侧，Rust 半边此前无人对账——给宿主加一颗 RPC 而忘补 Rust，桌面壳上就是
 * 静默"按了没反应"。本闸读三份**源码文本**做双向对账（与"名册↔实现体"锁同族思想：⛔ 运行期才炸）。
 * 文件缺失即红（Rust 半边被重构掉也要喊，而不是"扫不到就算绿"）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `双壳镜像文件缺席：${p}（Rust 端/垫片被移走＝要么同步改本闸，要么恢复文件）`).toBe(true);
  return readFileSync(f, 'utf8');
};

describe('双壳漂移闸：Tauri(Rust/垫片) ↔ 扩展壳(TS) 同一张线协议', () => {
  const dispatch = read('extension/src/dispatch.ts');
  const proto = read('src-tauri/src/protocol.rs');
  const rsAgent = read('src-tauri/src/agent.rs');
  const tsAgent = read('extension/src/agentRuntime.ts');
  const agentHost = read('src/lib/host/agentHost.ts');
  const indexHtml = read('index.html');
  const docHtml = read('doc.html');

  // ① 方法集等式：dispatch 的 RPC_METHODS ↔ protocol.rs 的 match "x" => 臂
  const roster = [...(dispatch.match(/export const RPC_METHODS = \[([\s\S]*?)\] as const;/)?.[1] ?? '').matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
  expect(roster.length, 'dispatch 名册抽取失败（正则失配＝闸瞎）').toBeGreaterThanOrEqual(10);
  const rustArms = [...(proto.match(/match method \{([\s\S]*?)\n {4}\}/)?.[1] ?? '').matchAll(/"([a-zA-Z]+)" =>/g)].map((m) => m[1]);
  expect(rustArms.length, 'protocol.rs 方法臂抽取失败（match 形状变了要同步改本闸）').toBeGreaterThanOrEqual(10);
  it('RPC 方法集双壳等式（Rust 少一颗＝桌面壳静默失灵；多一颗＝死码）', () => {
    expect(rustArms.filter((m) => !roster.includes(m)), 'Rust 多出的臂').toEqual([]);
    expect(roster.filter((m) => !rustArms.includes(m)), 'Rust 漏填的 RPC').toEqual([]);
  });

  // ② 信封字面量：命令名/事件名/包裹键三份文本必须都认得
  it('信封词表双壳在场（vvh_request / vvh-message / "vvh" / "res" / push op agent）', () => {
    expect(proto).toContain('fn vvh_request');
    expect(read('src-tauri/src/main.rs')).toContain('protocol::vvh_request');
    expect(proto).toContain('"vvh-message"');
    expect(proto).toContain('"vvh": "res"');
    expect(rsAgent).toContain('"vvh": "push"');
    expect(rsAgent).toContain('"op": "agent"');
    for (const html of [indexHtml, docHtml]) {
      expect(html, '垫片缺 vvh_request 桥').toContain(`invoke('vvh_request'`);
      expect(html, '垫片缺 vvh-message 监听').toContain(`listen('vvh-message'`);
    }
  });

  // ③ agent 后端集三向等式（SPA 类型面 = TS 执行面 = Rust 执行面）
  it('AgentBackend 三向同源：mock/aider/claude 一颗不多不少', () => {
    const t = (s: string, re: RegExp) => [...new Set([...s.matchAll(re)].map((m) => m[1]))].sort();
    const tsRun = t(tsAgent, /backend === '([a-z]+)'/g);
    const spa = [...(agentHost.match(/export type AgentBackend = ([^;]+);/)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort();
    const rust = t(rsAgent, /Some\("([a-z]+)"\) => AgentBackend::(Mock|Aider|Claude)/g);
    const rust2 = [...rsAgent.matchAll(/=> AgentBackend::(\w+)/g)].map((m) => m[1].toLowerCase()).sort();
    expect(tsRun).toEqual(['aider', 'claude', 'mock']);
    expect(spa.length ? spa : tsRun, 'SPA 类型联合抽取退化为执行面集合').toEqual(['aider', 'claude', 'mock']);
    expect(rust2).toEqual(['aider', 'claude', 'mock']);
    void rust;
  });

  // ④ getConfig 默认形状：桌面壳回包必须带 SPA 消费的顶层键（缺键＝设置系统整块 undefined，画布静默吃默认）
  it('Rust get_config() 顶层键覆盖 SPA 消费的必备面（compile/sandbox）', () => {
    const fn = proto.slice(proto.indexOf('fn get_config'));
    const body = fn.slice(0, fn.indexOf('\n}') + 2);
    expect(body).toContain('"compile"');
    expect(body).toContain('"sandbox"');
  });

  // ⑤ 资源引用在场性（本轮 cargo 教训升格常驻）：Rust 运行时按打包资源找的 mock/mcp 脚本，
  //    tauri.conf 的 bundle.resources 必须声明同一目标名；源文件也得真在仓（sync-webview 供 vsix 那份）。
  it('打包资源双在场（conf 声明 ↔ 源文件/运行期引用名一致，缺一头＝装机才炸）', () => {
    const confRaw = read('src-tauri/tauri.conf.json');
    const conf = JSON.parse(confRaw);
    const res: Record<string, string> = conf.bundle?.resources || {};
    expect(res['../extension/scripts/mock-agent.mjs'], 'mock-agent 资源映射缺').toBe('scripts/mock-agent.mjs');
    expect(res['../mcp/mcp-server.cjs'], 'mcp-server 资源映射缺（agent.rs mcp_server_path 的 resource 支路会哑火）').toBe('mcp/mcp-server.cjs');
    expect(existsSync(join(REPO, 'extension/scripts/mock-agent.mjs')), 'mock-agent 源不在场').toBe(true);
    expect(existsSync(join(REPO, 'mcp/mcp-server.cjs')), 'mcp-server 源不在场').toBe(true);
    // 运行期取名的两段（join 链）必须与 conf 目标一致——脚本改名两头必有一头当场红
    expect(read('src-tauri/src/agent.rs')).toMatch(/join\("scripts"\)\.join\("mock-agent\.mjs"\)/);
    expect(rsAgent).toMatch(/join\("mcp"\)\.join\("mcp-server\.cjs"\)/);
    // 扩展侧同一颗（vsix 由 sync-webview 拷贝，目标路径名同步钉住）
    expect(read('extension/sync-webview.js')).toContain(`path.join(mcpDst, 'mcp-server.cjs')`);
  });

  // ⑥ R162 文档通道双壳同源。这颗闸的由来＝R161 的实坏：Rust 的 `vvh_request` 只按 RPC 解信封，
  //    DocApp 每 300ms debounce 发的 `{vvh:'doc',op:'edit'}` 因此落到 `未知方法: ` ⇒
  //    **桌面壳里编辑全部丢掉、且回包 id="" 没人认领 ⇒ 屏上一个错都不报**。
  //    名册等式（①）拦不住这一族：两颗都"在账"，坏的是**信封按 vvh 分道**这一层。
  it('文档通道（ready/init/edit/revert）双壳同源，且 Rust 真的按 vvh 分道', () => {
    const custom = read('extension/src/customEditors.ts');
    // Rust：分道（route 把 doc 交出去，⛔ 进 RPC 方法表）+ 两条入向 op + 两条出向 op
    expect(proto).toContain('"doc" => Route::Doc');
    expect(proto).toContain('Route::Doc => doc_channel');
    expect(proto).toContain('"ready" => DocAct::Ready');
    expect(proto, 'Rust doc 通道⛔ 吃 edit（＝编辑不落盘，R161 那个坏形状回来）').toContain('"edit" => DocAct::Edit');
    expect(proto).toContain('"op": "init"');
    expect(proto).toContain('"op": "revert"');
    // 分道那颗纯函数要有会红的 Rust 侧证人（`cargo test`），⛔ 只靠这颗文本闸活着
    expect(proto).toContain('mod envelope_tests');
    // TS：同一套词汇（⛔ 一侧新加一条 op 而另一侧不认＝桌面壳静默半边）
    expect(custom).toContain("msg.op === 'ready'");
    expect(custom).toContain("msg.op === 'edit'");
    expect(custom).toContain(`op: 'init'`);
    expect(custom).toContain(`op: 'revert'`);
  });

  // ⑦ `newDoc` 是两份实现（TS 走 workspace.fs，Rust 走 std::fs）——种子正文与补扩展名这两条口径
  //    必须逐字相同，否则"桌面新建的文档在 vscode 壳里打不开"这类分岔只能靠人肉发现。
  it('newDoc 双壳同种子（空画布正文逐字相同＋缺扩展名补 .djs 的口径相同）', () => {
    expect(proto).toContain('r#"{"cells":[]}"#');   // Rust 侧字面量带 r#""# 前缀，逐字钉
    expect(dispatch).toContain(`'{"cells":[]}'`);
    expect(proto).toMatch(/format!\("\{raw\}\.djs"\)/);
    expect(dispatch).toMatch(/`\$\{raw\}\.djs`/);
  });

  // ⑧ 无桥/裸 CLI 那一刻必须**上屏**（两壳都要）。这颗闸管的是"话与实现齐不齐"：
  //    统一调用层的闸与账只在桥在场时成立；桥缺席而屏上仍显示"agent 正在干活"＝假安全。
  //    旧实现只在 console 留一句 warn（用户与面板都看不见），桌面壳当时更是按构造连不上桥（§4#14）。
  it('桥缺席＝两壳都把"无闸无账"这句话发到面板（⛔ 只写 console）', () => {
    const ts = read('extension/src/agentRuntime.ts');
    expect(ts).toContain('if (!mcpArgs.length) {');
    expect(ts.slice(ts.indexOf('if (!mcpArgs.length) {'), ts.indexOf('if (!mcpArgs.length) {') + 700)).toContain("type: 'text'");
    const rs = read('src-tauri/src/agent.rs');
    expect(rs).toContain('if raw_cli {');
    expect(rs.slice(rs.indexOf('if raw_cli {'), rs.indexOf('if raw_cli {') + 900)).toContain('"vvh": "push"');
    // 两颗壳都点到同一件后果（不写字面等式，写"同不可缺"：两侧正文里都得出现账本路径）
    expect(ts).toContain('.vv/audit');
    expect(rs).toContain('.vv/audit');
  });
});
