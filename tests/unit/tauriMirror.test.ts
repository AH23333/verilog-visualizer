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
import { VV_SPECS } from '../../shared/hostConfig';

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
  const appHtml = read('app.html');

  // ① 方法集等式：dispatch 的 RPC_METHODS ↔ protocol.rs 的 match "x" => 臂
  const roster = [...(dispatch.match(/export const RPC_METHODS = \[([\s\S]*?)\] as const;/)?.[1] ?? '').matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
  expect(roster.length, 'dispatch 名册抽取失败（正则失配＝闸瞎）').toBeGreaterThanOrEqual(10);
  const rustArms = [...(proto.match(/match method \{([\s\S]*?)\n {4}\}/)?.[1] ?? '').matchAll(/"([a-zA-Z]+)" =>/g)].map((m) => m[1]);
  expect(rustArms.length, 'protocol.rs 方法臂抽取失败（match 形状变了要同步改本闸）').toBeGreaterThanOrEqual(10);
  it('RPC 方法集双壳等式（Rust 少一颗＝桌面壳静默失灵；多一颗＝死码）', () => {
    expect(rustArms.filter((m) => !roster.includes(m)), 'Rust 多出的臂').toEqual([]);
    expect(roster.filter((m) => !rustArms.includes(m)), 'Rust 漏填的 RPC').toEqual([]);
  });

  // ①-b（R163-A）：必填闸的共享真相——apiRequired.json ↔ dispatch RPC_SCHEMAS.required 逐颗相等（缺＝桌面闸看假册）。
  const reqFixtures = JSON.parse(read('shared/apiRequired.json'));
  it('fixture 必填表 ↔ RPC_SCHEMAS.required 逐颗相等（R163-A；名册颗数同钉）', () => {
    expect(roster.length, '名册颗数（R163-A 17＝写正文；R163-C 18＝审批回执；R195 19＝姿态读数）').toBe(19);
    expect([...reqFixtures.methods].sort(), 'fixture 名册 vs dispatch 名册分家').toEqual([...roster].sort());
    const seg = dispatch.slice(dispatch.indexOf('const RPC_SCHEMAS'), dispatch.indexOf('export function registerRpcTools'));
    expect(seg.length, 'RPC_SCHEMAS 抽不到＝这把尺瞎').toBeGreaterThan(200);
    for (const m of roster as Array<(typeof roster)[number]>) {
      // 条目切片＝按本层两颗 `  name: {` 定界（一行式条目同样吃到下一颗为止），颗内才找 required——跨颗误吃⛔
      const entryStart = seg.indexOf('\n  ' + m + ': {');
      expect(entryStart, 'RPC_SCHEMAS 抽不到 ' + m + '（闸瞎）').toBeGreaterThanOrEqual(0);
      const nextEntry = seg.slice(entryStart + 1).search(/\n  \w+: \{/);
      const entryBody = nextEntry < 0 ? seg.slice(entryStart) : seg.slice(entryStart, entryStart + 1 + nextEntry);
      const reqRe = /required: \[([\s\S]*?)\]/.exec(entryBody);
      const tsReq = reqRe ? reqRe[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort() : [];
      const fixReq = [...((reqFixtures.required as Record<string, string[]>)[m] ?? [])].sort();
      expect(tsReq, m + '：schema 必填与册分家（fix=' + fixReq + ' ts=' + tsReq + '）').toEqual(fixReq);
    }
  });

  // ①-c（R163-A）：写正文的桌面镜像——射程/跳目录/帽三颗与 TS 正本同值（pathFixtures 同法成对判；Rust 抄⛔ 走样）。
  it('R163-A 写正文镜像三颗同值（SOURCE_WRITE_EXT·SCAN_EXCLUDE_DIRS·TEXT_WRITE_CAP）', () => {
    const toolsFsSrc = read('extension/src/toolsFs.ts');
    let mres = /export const SOURCE_WRITE_EXT = \[([^\]]*)\]/.exec(toolsFsSrc);
    expect(mres !== null, 'toolsFs 射程抽不到＝闸瞎').toBe(true);
    const tsExts = mres![1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
    const rsExts = /const SOURCE_WRITE_EXT: \[[^\]]*\] = \[([^\]]*)\]/.exec(proto);
    expect(rsExts, 'Rust ⛔ 射程镜像').not.toBe(null);
    expect(rsExts![1].split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean).sort(), 'Rust 射程分家').toEqual(tsExts);
    const ps = read('shared/projectScan.ts');
    mres = /export const SCAN_EXCLUDE_DIRS[^=]*= \[([^\]]*)\]/.exec(ps);
    expect(mres !== null, 'projectScan 跳目录正本抽不到').toBe(true);
    const tsSkip = mres![1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
    const rsSkip = /const SCAN_EXCLUDE_DIRS: \[[^\]]*\] = \[([^\]]*)\]/.exec(proto);
    expect(rsSkip, 'Rust ⛔ SCAN_EXCLUDE_DIRS 镜像').not.toBe(null);
    expect(rsSkip![1].split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean).sort(), 'Rust 跳目录分家').toEqual(tsSkip);
    let cap = /const TEXT_WRITE_CAP = (\d+) \* (\d+)/.exec(toolsFsSrc);
    expect(cap !== null, 'toolsFs 帽抽不到').toBe(true);
    const tsCap = Number(cap![1]) * Number(cap![2]);
    const rsCap = /const TEXT_WRITE_CAP: u64 = (\d+) \* (\d+)/.exec(proto);
    expect(rsCap, 'Rust ⛔ TEXT_WRITE_CAP 镜像').not.toBe(null);
    expect(Number(rsCap![1]) * Number(rsCap![2]), 'Rust 写帽分家').toBe(tsCap);
  });

  // ①-d（R163-A）：Rpc/Doc 支路的闸账接线在场（trace/log/check_required 缺席＝桌面无闸无账，静默失灵）。
  it('R163-A 桌面 Rpc/Doc 接线在场（无闸无账＝静默失灵）', () => {
    expect(proto, 'Rust ⛔ check_required 闸').toContain('fn check_required');
    expect(proto, 'Rpc 支路没接账').toContain('log(&project_root(&state)');
    expect(proto, '信封没带 trace（人手里那串对不上账）').toContain('m.insert("trace".into()');
    expect(proto, 'doc:edit 没上账').toContain('"doc:edit"');
    expect(proto, 'doc:completeBindings 没上账').toContain('"doc:completeBindings"');
  });

  // ⏬1-e（R163-B 立·R163-C 改写）：桌面桥注册表与扩展壳同名同册——写面放开后钉的不再是"零写面"，
  // 而是"写面 逃出拍板册＋审批颗⛔ 逃出四名单＋放行必经浮卡"三道（GATE_LAYERS:604 的"两壳写面同册"在此兑现）。
  it('R163-B/C 桌面桥注册表同名同册＋写面⊆拍板册＋审批链接线（byte 流形防复活）', () => {
    const rs = read('src-tauri/src/mcpserver.rs');
    const ids = [...rs.matchAll(/id: "([a-z]+\.[A-Za-z]+)"/g)].map((m) => m[1]);
    expect(ids.length, '注册表抽不到＝这把尺瞎').toBeGreaterThanOrEqual(8);
    const api = JSON.parse(read('extension/api/vv-api.defaults.json'));
    const mcpIds: string[] = Object.entries(api.tools as Record<string, { surfaces?: string[] }>)
      .filter(([, t]) => (t.surfaces || []).includes('mcp')).map(([id]) => id);
    expect(ids.filter((i) => !mcpIds.includes(i)), '桌面注册表挂了扩展壳 mcp 面没在册的名字＝假同名牌子').toEqual([]);
    // 桌面写面（side_effects 非 none 的颗）必须整颗在扩展壳 MCP_WRITE 拍板册里——⛔ 桌面自造第 20 颗写面
    const MCP_WRITE = ['bindings.complete', 'bindings.materialize', 'bindings.set', 'circuits.toggle',
      'compile.compileAndShow', 'compile.completeBindings',
      'fs.createFile', 'fs.createFolder',
      'fs.delete', 'fs.duplicateFile', 'fs.duplicateFolder', 'fs.import', 'fs.move', 'fs.rename', 'fs.writeTextFile',
      'host.copyToSandbox', 'host.importLegacyData', 'host.saveExportFile', 'host.setDocBindings'];
    // 条目切片（首版整档 matchAll 跨条目误吃——sys.listTools 的"最近 requires_approval:true"是邻条的，假红实录）
    const entries = [...rs.matchAll(/id: "([a-z]+\.[A-Za-z]+)"([\s\S]*?)(?=\n    DesktopTool \{|\n\];)/g)];
    expect(entries.length, '条目切片抽不到＝这把尺瞎').toBeGreaterThanOrEqual(8);
    const seBad = entries.filter(([, , body]) => /side_effects: "(?!none)/.test(body)).map(([, id]) => id);
    expect(seBad.filter((id) => !MCP_WRITE.includes(id)), '桌面写面逃出拍板册（两壳写面同册对账）').toEqual([]);
    // R197·审批档与副作用标签**逐颗对契约**（旧版这里手抄了一份"四颗名单"，那份抄本自己就过期了：
    // 漏 importLegacyData、多两颗契约里 false 的 ⇒ 桌面 registry 抄出三处分岔，其中一颗是 fail-open）。
    // ⇒ 档位只许契约一处定：要改哪颗要不要人点头，改 vv-api.defaults.json，两壳同动，这把尺负责抓"抄漂了"。
    type CTA = { perm?: string, sideEffects?: string, requiresApproval?: boolean, surfaces?: string[], returns?: string };
    const ctApi = (api.tools ?? {}) as Record<string, CTA>;
    // 有意分岔名单（与 cargo 那颗 `registry_authorization_matches_the_contract` 里的同一份，两颗尺各自也反向查过期）。
    // R198 起 `returns` 按契约的 ` | ` **分支**比 ⇒ `sys.listTools` 从名单里销账（两壳各交一支，且都带 total＋scope 说清交了哪一支）。
    // 只剩一颗真分岔：host.saveExportFile＝契约 `string|false` 那支 `false`＝"用户在保存对话框取消"，桌面壳不弹对话框＝那支永不出现。
    const KNOWN_DIV = ['host.saveExportFile'];
    const onBranch = (want: string, got: string) => want.split(' | ').includes(got);
    const fields = entries.map(([, id, body]) => ({
      id,
      perm: /perm:\s*"([^"]+)"/.exec(body)?.[1] ?? null,
      sideEffects: /side_effects:\s*"([^"]+)"/.exec(body)?.[1] ?? null,
      returns: /returns:\s*"([^"]+)"/.exec(body)?.[1] ?? '',
      requiresApproval: /requires_approval:\s*true/.test(body),
    }));
    expect(fields.length, '条目切片掉到 8 颗以下＝这把尺瞎（不是"没问题"）').toBeGreaterThanOrEqual(8);
    const authBad: string[] = [];
    for (const f of fields) {
      const ct = ctApi[f.id];
      if (!ct) { authBad.push(`${f.id}：契约查无此 id`); continue; }
      if ((ct.perm ?? 'read') !== (f.perm ?? 'read')) authBad.push(`${f.id}·perm 桌面=${f.perm} 契约=${ct.perm}`);
      if ((ct.sideEffects ?? 'none') !== (f.sideEffects ?? 'none')) authBad.push(`${f.id}·sideEffects 桌面=${f.sideEffects} 契约=${ct.sideEffects}`);
      if ((ct.requiresApproval === true) !== f.requiresApproval) authBad.push(`${f.id}·requiresApproval 桌面=${f.requiresApproval} 契约=${ct.requiresApproval === true}`);
      const want = ct.returns ?? '';
      if (want && !onBranch(want, f.returns) && !KNOWN_DIV.includes(f.id)) authBad.push(`${f.id}·returns 桌面=${f.returns} 契约=${want}`);
    }
    expect(authBad, '桌面注册表的授权档／回值形状抄漂（真源＝契约）：\n' + authBad.join('\n')).toEqual([]);
    // 反向：名单里每一颗**现在确实还分岔**（⛔ 让过期名单把闸养瞎——修好了就得回来删这颗）
    const still = KNOWN_DIV.filter((id) => !onBranch(ctApi[id]?.returns ?? '', fields.find((f) => f.id === id)?.returns ?? ''));
    expect(still.sort(), '有意分岔名单里有颗已经不再分岔（该销账）').toEqual([...KNOWN_DIV].sort());
    // 反向也要相等：契约说要点头的颗，只要入了桌面册就必须真的会问人（⛔ 一颗 fail-open 就是一条绕审的路）
    const wantAp = Object.keys(ctApi).filter((id) => ctApi[id].requiresApproval === true && fields.some((f) => f.id === id)).sort();
    expect(fields.filter((f) => f.requiresApproval).map((f) => f.id).sort(), '桌面审批颗 ≠ 契约档位∩桌面名册')
      .toEqual(wantAp);
    // 审批链接线：放行前必过 host.approval（NOT_APPROVED 码在）＋回执第 18 颗双壳都接
    expect(rs, '审批闸失踪（写面直接放行＝假安全）').toContain('API_NOT_APPROVED');
    expect(rs, '审批放行 verdict=approved 失踪（与扩展壳账同词）').toContain('"approved"');
    expect(proto, '桌面回执 RPC 臂失踪（agentApproval 第 18 颗）').toContain('"agentApproval" =>');
    const host = read('extension/src/dispatch.ts');
    expect(host, '扩展壳 agentApproval 臂失踪（名册等式①会红，这条钉语义真话）').toContain("case 'agentApproval'");
    expect(rs, 'FFI 服务层失踪（桥回假状）').toContain('CreateNamedPipeW');
    expect(rs, '消息模式⛔ 复活（Node 管道＝byte 流，mcp-server.cjs 连不上消息管；87 探针实锤在册）').not.toContain('PIPE_TYPE_MESSAGE');
    expect(rs, 'SHA-1 手写失踪（管名对账的地基）').toContain('fn sha1_hex');
    expect(rs, '身份两颗⛔ 硬编码回 ui（MCP 线＝agent/mcp，R154 分维）').toContain('"agent", "mcp"');
  });

  // ② 信封字面量：命令名/事件名/包裹键三份文本必须都认得
  it('信封词表双壳在场（vvh_request / vvh-message / "vvh" / "res" / push op agent）', () => {
    expect(proto).toContain('fn vvh_request');
    expect(read('src-tauri/src/main.rs')).toContain('protocol::vvh_request');
    expect(proto).toContain('"vvh-message"');
    expect(proto).toContain('"vvh": "res"');
    expect(rsAgent).toContain('"vvh": "push"');
    expect(rsAgent).toContain('"op": "agent"');
    // 三颗入口逐颗问（R164 补上 app.html：那颗垫片缺席时，首页两节工程卡在桌面壳里从不出现——
    // 两壳同源只覆盖画布／文档两颗，启动页这颗⛔ 桥＝R162 那批"看起来做完了"的整节 UI 实际⛔ 跑过）
    for (const [who, html] of [['index.html', indexHtml], ['doc.html', docHtml], ['app.html', appHtml]] as Array<[string, string]>) {
      expect(html, `${who} 垫片缺 vvh_request 桥`).toContain(`invoke('vvh_request'`);
      expect(html, `${who} 垫片缺 vvh-message 监听`).toContain(`listen('vvh-message'`);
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

  // ④ getConfig 的键面：桌面回包必须带 SPA 消费的顶层键（缺键＝设置系统整块 undefined，画布静默吃默认）。
  // R199／#116 把这颗格子的问法**收紧**了：旧版只在 Rust 函数体里数 `"compile"`／`"sandbox"` 两个字面量——
  // 而那正是"写死的字面量冒充用户配置"的形态。现在问两件更硬的事：
  //   a) `get_config` 走的是那颗折叠主人（⛔ 再自己拼一份默认值）＋交回出处四颗；
  //   b) Rust 那张表的**键集**与 TS 的 `VV_SPECS` 逐颗相同（两壳各交一半键＝本批要灭的那族缺陷）。
  it('Rust get_config() 走折叠主人、交回出处四颗，且表本体与 TS 的 VV_SPECS 同键集', () => {
    const fn = proto.slice(proto.indexOf('fn get_config'));
    const body = fn.slice(0, fn.indexOf('\n}') + 2);
    expect(body, 'getConfig 又自己拼默认值了（那颗写死的字面量＝本批摘掉的债，⛔ 回来）').toContain('fold_vv_settings');
    for (const k of ['sourceKind', 'sourcePath', 'sourceError', 'ignored', 'editorFontSize'])
      expect(body, `回包缺 ${k} 这颗`).toContain(`"${k}"`);
    const rustKeys = [...new Set([...proto.matchAll(/VVSpec \{ key: "([^"]+)"/g)].map((m) => m[1]))].sort();
    expect(rustKeys.length, 'Rust 折叠表的键数⛔ 是零（尺聋）').toBeGreaterThanOrEqual(14);
    expect(rustKeys, '两壳的折叠表键集分岔').toEqual(VV_SPECS.map((s) => s.key).sort());
    const rustSects = [...new Set([...proto.matchAll(/sect: "([a-z]+)"/g)].map((m) => m[1]))].sort();
    expect(rustSects, 'Rust 表的域名单').toEqual([...new Set(VV_SPECS.map((s) => s.section))].sort());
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
    // 扩展侧同一颗（vsix 由同步步拷贝，目标路径名同步钉住）
    expect(read('extension/sync-webview.js'), '打包同步行踪不明（同步步改名要先改这里）').toContain("require('./sync-mcp')");
    expect(read('extension/sync-mcp.js'), '同步步⛔ 再产出那颗镜像').toContain(`'mcp-server.cjs'`);
  });

  // ⑥ R162 文档通道双壳同源。这颗闸的由来＝R161 的实坏：Rust 的 `vvh_request` 只按 RPC 解信封，
  //    DocApp 每 300ms debounce 发的 `{vvh:'doc',op:'edit'}` 因此落到 `未知方法: ` ⇒
  //    **桌面壳里编辑全部丢掉、且回包 id="" 没人认领 ⇒ 屏上一个错都不报**。
  //    名册等式（①）拦不住这一族：两颗都"在账"，坏的是**信封按 vvh 分道**这一层。
  it('文档通道双壳同源：入向三颗（ready/edit/completeBindings）＋出向四颗（init/revert/siblings/bindingsWritten）', () => {
    const custom = read('extension/src/customEditors.ts');
    const docApp = read('src/doc/DocApp.tsx');
    // Rust：分道（route 把 doc 交出去，⛔ 进 RPC 方法表）+ 三条入向 op + 四条出向 op
    expect(proto).toContain('"doc" => Route::Doc');
    expect(proto).toContain('Route::Doc => doc_channel');
    expect(proto).toContain('"ready" => DocAct::Ready');
    expect(proto, 'Rust doc 通道⛔ 吃 edit（＝编辑不落盘，R161 那个坏形状回来）').toContain('"edit" => DocAct::Edit');
    expect(proto, 'Rust doc 通道⛔ 吃 completeBindings（＝桌面那颗「写全配置」是哑按钮，R167e）').toContain('"completeBindings" => DocAct::CompleteBindings');
    for (const op of ['init', 'revert', 'siblings', 'bindingsWritten']) {
      expect(proto, `Rust 出向⛔ 发 ${op}（扩展壳会发＝两壳射程不等）`).toContain(`"op": "${op}"`);
      expect(custom, `扩展壳⛔ 发 ${op}（漂移的另一半：只补桌面壳也红）`).toContain(`op: '${op}'`);
      // 画布那一头也得认这句——宿主会发、消费者⛔ 接＝消息在半路没人领（R161 的 id="" 黑洞同族）
      expect(docApp, `DocApp ⛔ 接 ${op}`).toContain(`'${op}'`);
    }
    // 分道那颗纯函数要有会红的 Rust 侧证人（`cargo test`），⛔ 只靠这颗文本闸活着
    expect(proto).toContain('mod envelope_tests');
    // TS：同一套词汇（⛔ 一侧新加一条 op 而另一侧不认＝桌面壳静默半边）
    expect(custom).toContain("msg.op === 'ready'");
    expect(custom).toContain("msg.op === 'edit'");
    expect(custom, '扩展壳⛔ 认 completeBindings（画布那颗按钮交上来的东西没人落表）').toContain("msg.op === 'completeBindings'");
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
    // R188 之后那句不再是"裸 CLI 一律无闸无账"，而是**按姿态现算**（默认档已摘原生写面＝它根本改不了文件）。
    // 这颗闸管的那一维没换：面板上必须出现那句后果，且那句话必须由 posture 派生，⛔ 再是一句硬编常量。
    expect(rs).toContain('let posture_line: Option<String> = if !raw_cli');
    expect(rs).toContain('if let Some(line) = posture_line {');
    expect(rs.slice(rs.indexOf('if let Some(line) = posture_line {'), rs.indexOf('if let Some(line) = posture_line {') + 900)).toContain('"vvh": "push"');
    expect(rs, 'Rust 又把默认档位硬编回 bypassPermissions＝两壳的安全默认岔开').not.toContain('"bypassPermissions".to_string()');
    // 两颗壳都点到同一件后果（不写字面等式，写"同不可缺"：两侧正文里都得出现账本路径）
    expect(ts).toContain('.vv/audit');
    expect(rs).toContain('.vv/audit');
  });

  // ⑨ R164 桌面编译通路的**四根接线**都要在场。这颗闸管的族＝"共享只做了一半"：
  //    引擎搬进 `shared/` 只解决"判断⛔ 三份"，而桌面壳要真出图还得 fs 原语（Rust 两臂）、
  //    画布接线（buildClosure 吃 RPC）与入口（首页选源卡）——少任何一根，症状都是"点了没反应"，
  //    而且每少一根都能在其余三根的见证下"看起来做完了"（R161/R162 那一族的形状）。
  it('桌面编译通路四根接线齐全（Rust 臂 / 画布引擎接线 / 入口选源 / 前端调用点）', () => {
    expect(proto, 'Rust⛔ listSources 臂＝桌面首页列不出源码').toContain('"listSources" =>');
    expect(proto, 'Rust⛔ readSource 臂＝画布拿不到正文，闭包一颗也建不起来').toContain('"readSource" =>');
    const glue = read('src/lib/bridgeCompile.ts');
    expect(glue, '画布接线没吃那颗共享引擎＝桌面自算闭包会漂出第二份实现').toContain('buildClosure(');
    expect(glue).toContain('bridgeReadSource');
    expect(glue, '绑定表要接宿主那颗（R152 权威语义的一半）').toContain('getAllBindings');
    const canvas = read('src/canvas/CanvasApp.tsx');
    expect(canvas, '画布⛔ 认 ?src=＝首页那张卡点进去还是空画布').toContain('srcParam()');
    expect(canvas).toContain('compileSourceViaBridge(');
    expect(read('src/app/Home.tsx'), '首页⛔ 列源码卡＝编译通路没有入口').toContain('bridgeListSources');
    const bridge = read('src/lib/host/desktop.ts');
    expect(bridge).toContain(`'listSources'`);
    expect(bridge).toContain(`'readSource'`);
  });

  // ⑩ 域界与字节帽**双壳同数**（R164 新登记的"第二真源"风险）。
  //    `shared/verilogDomain.ts` 是域界主人，Rust 侧⛔ 吃 TS（没有共享编译器）只能各写一份——
  //    这份"没办法"必须由闸门看着：只在 TS 里加一颗 `.svh`，桌面壳就会列不出它（画布⛔ 报错、
  //    屏幕上什么都没发生），正是 X8 那一族在桌面壳里的复活。
  it('域界扩展名与文件桥字节帽双壳同数（Rust 那份抄⛔ 走样）', () => {
    const domain = read('shared/verilogDomain.ts');
    const nums = (expr: string): number => expr.trim().split('*').reduce((a, b) => a * Number(b.trim()), 1);
    const grab = (text: string, re: RegExp, quote: RegExp, label: string): string[] => {
      const body = re.exec(text)?.[1];
      expect(body, `${label} 抽取失配（改写法要同步改本闸，⛔ 让"两边都抽不到"当绿）`).toBeTruthy();
      return [...(body as string).matchAll(new RegExp(quote.source, 'g'))].map((m) => m[1]).sort();
    };
    const tsVerilog = grab(domain, /export const VERILOG_EXT = \[([^\]]*)\]/, /'([a-z]+)'/, 'TS VERILOG_EXT');
    const tsSandbox = grab(domain, /export const SANDBOX_EXT = \[([^\]]*)\]/, /'([a-z]+)'/, 'TS SANDBOX_EXT');
    const rsVerilog = grab(proto, /const VERILOG_EXT: \[[^\]]*\] = \[([^\]]*)\];/, /"([a-z]+)"/, 'Rust VERILOG_EXT');
    const rsSandbox = grab(proto, /const SANDBOX_EXT: \[[^\]]*\] = \[([^\]]*)\];/, /"([a-z]+)"/, 'Rust SANDBOX_EXT');
    expect(rsVerilog, `编译域双壳分岔：TS=${tsVerilog} Rust=${rsVerilog}`).toEqual(tsVerilog);
    expect(rsSandbox, `沙盒域双壳分岔：TS=${tsSandbox} Rust=${rsSandbox}`).toEqual(tsSandbox);
    // 旧版部件档那一颗是单字符串（`.gate`）——Rust 的 `is_bridge_readable` 与 TS 的 `isBindingTargetValue` 都得认它
    expect(domain).toContain(`export const LEGACY_PART_EXT = 'gate'`);
    expect(proto).toContain(`const LEGACY_PART_EXT: &str = "gate"`);
    const tsCap = nums(/export const SOURCE_READ_CAP_BYTES = ([^;]+);/.exec(domain)?.[1] ?? '');
    const rsCap = nums(/const SOURCE_READ_CAP_BYTES: u64 = ([^;]+);/.exec(proto)?.[1] ?? '');
    expect(tsCap, 'TS 侧字节帽抽取失败＝闸瞎').toBeGreaterThan(0);
    expect(rsCap, `文件桥字节帽双壳分岔：TS=${tsCap} Rust=${rsCap}`).toBe(tsCap);
  });

  // ⑫ R165 两壳**报错形状**同源（§4#18）。这族坏法的形状：TS 侧每条抛串带 `[API_*]` 机读前缀、
  //    信封另发 `code`/`hint`/`trace`；Rust 侧当时逐颗写裸中文 ⇒ 同一件失败两壳两种线索，
  //    按码分流的一方（画布、要在最坏情况下自查的 agent）在桌面壳永远分不出来。
  //    这颗闸问三件事：前缀由构造保证（每颗 Err 都走 errf）、码集⊆TS 词表、前端真把键挂回 Error。
  it('两壳失败串都带同一套机读码（Rust 每颗 Err 走 errf；码集⊆TS 词表；前端接回 Error）', () => {
    const registry = read('extension/src/toolRegistry.ts');
    const codeBlock = /readonly code:([\s\S]*?)message: string/.exec(registry)?.[1] ?? '';
    const tsCodes = [...codeBlock.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(tsCodes.length, 'TS 码词表抽取失配（constructor 形状变了要同步改本闸）').toBeGreaterThanOrEqual(9);
    expect(proto, 'Rust 侧⛔ 那颗前缀构造处（有人在正文里手打 [API_ ＝第二真源）').toContain('fn errf(');
    expect(proto).toContain('fn err_code(');
    expect(proto, '失败信封⛔ 发 code ⇒ 桌面壳调用方还是分不出来').toContain('fn failure_envelope(');
    expect(proto).toContain('m.insert("code".into()');
    // 逐颗 Err 站点都要走 errf（禁项式：只打在"构造失败串"这一形上，⛔ 扫到别的 `Err(`——那是 match 的 Err 分支）
    const rawReturns = [...proto.matchAll(/return Err\((?!errf\(|unknown_method\()/g)];
    expect(rawReturns, `Rust 有 ${rawReturns.length} 处 return Err ⛔ 走 errf（前缀会漏）`).toEqual([]);
    const rawMapErr = [...proto.matchAll(/\.map_err\(\|e\| (?!errf\()/g)];
    expect(rawMapErr, `Rust 有 ${rawMapErr.length} 处 map_err ⛔ 走 errf`).toEqual([]);
    // ⚠ 抽码要⛔ 只认单行形状：`errf(\n  "TOO_LARGE",` 那种把参数换行的写法本仓合法（rustfmt 风格），
    //   旧尺 `errf\("` 会整颗漏掉它 ⇒ "码集⊆TS 词表"那一格对 TOO_LARGE 恒不提问（R166 复查现读）。
    const rsCodes = [...proto.matchAll(/errf\(\s*"([A-Z_]+)"/g)].map((m) => m[1]);
    const rsCodeSet = new Set(rsCodes);
    expect(rsCodeSet.size, 'Rust 侧一颗码都没有＝上面两条禁项式全空跑').toBeGreaterThanOrEqual(5);
    // 正件（防"抽不到当绿"）：TOO_LARGE 只活在跨行那一形里，它必须在册
    expect([...rsCodeSet].sort(), 'Rust 侧码集读数').toContain('TOO_LARGE');
    expect(rsCodes.filter((c) => !tsCodes.includes(c)), 'Rust 用了 TS 词表外的码（两壳词表分岔）').toEqual([]);
    // 前端半颗：信封里的三键要挂回 Error（修前只 new Error(d.error) ⇒ 三颗字面躺着没人接）
    const client = read('src/lib/host/vscodeHost.ts');
    expect(client).toContain('err.code = d.code');
    expect(client).toContain('err.hint = d.hint');
    expect(client).toContain('err.traceId = d.trace');
  });

  // ⑬ R166 两颗**写面回吐落点**双壳同源（§4#2 上半颗）。坏形状的样子＝一边回路径、一边回 true/null：
  //    桌面壳不弹系统另存对话框，"文件到哪儿去了"这句话只能长在返回值上；一边哑巴 ⇒ 那句恒空。
  //    顺带钉两件事：绑定表名只许一颗主人（改名＝桌面壳在同一份工程里读出一张空表），
  //    以及"这是不是桌面壳"只许一颗探测（那句话的措辞按壳分岔，散写三处迟早分家）。
  it('两颗写面在两壳都交回落点（⛔ true／null 哑巴）；表名与壳探测各一颗主人', () => {
    const files = read('extension/src/sandboxFiles.ts');
    const iface = read('src/lib/host/host.ts');
    // 接口声明＝这句话的射程
    expect(iface, '另存为声明 Promise<boolean> ⇒ 落点在服务端就被丢了').toContain('saveExportFile(bytes: Uint8Array, defaultName: string, mime: string): Promise<string | false>');
    expect(iface, '写表声明回 void ⇒ 画布问"写到哪张表"没人答得出').toContain('setDocBindings(docName: string, bindings: Record<string, string>): Promise<string>');
    // TS 半颗：两处 return 都交路径，⛔ 回 true
    expect(dispatch, '另存为回 true＝把刚落盘的名字丢了').not.toMatch(/writeFile\(target, bytes\);\s*\n\s*return true;/);
    expect(dispatch).toContain('return rootRel(projectRoot(context), target);');
    expect(dispatch).toContain('const table = await setDocBindings(');
    expect(dispatch).toContain('return table;');
    // Rust 半颗：同两臂（按**函数体**问，⛔ 拿全文的 `Ok(Value::Null)` 当反件——那头还有别的 no-op 臂。
    // 收口取 `\n}`＝顶格那颗：内部块都缩进 4 格，用 `\n {4}\}` 会在 `else { … }` 那格就截断——本批第一跑实测）
    const rsSave = /fn save_export[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    const rsSet = /fn set_doc_bindings[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    const rsTable = /fn write_doc_table[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    expect(rsSave, 'Rust 另存为那颗函数体抽取失配（形状变了要同步改本闸）').not.toBe('');
    expect(rsSet, 'Rust 写表那颗函数体抽取失配').not.toBe('');
    expect(rsSave).toContain('Ok(json!(final_name))');
    // R169：表名的主人从 set_doc_bindings 搬进两路共用的 `write_doc_table`（画布对话框与
    // 「写全配置」都交回同一张表名）——这句按**新形状**问，⛔ 让旧字面串把这条腿判死。
    expect(rsSet).toContain('write_doc_table(app, state, doc_name, &incoming)');
    expect(rsTable, 'Rust 落表那颗函数体抽取失配').not.toBe('');
    expect(rsTable).toContain('Ok(table_rel)');
    expect(rsSave, 'Rust 另存为回 true ⇒ 桌面壳那句话永远空').not.toContain('json!(true)');
    expect(rsSet, 'Rust 写表回 Null ⇒ 表名丢了').not.toContain('Ok(Value::Null)');
    expect(rsTable, 'Rust 落表回 Null ⇒ 表名丢了').not.toContain('Ok(Value::Null)');
    expect(rsTable, '无名文档那臂⛔ 落表（旧形状 join("") 之后 parent() 折到工程根上一层）').toContain('doc_table_rel');
    // 表名一颗主人：TS 正本 ↔ Rust 常量逐字相等
    const tsMeta = /export const META_FILE = '([^']+)'/.exec(files)?.[1];
    const rsMeta = /const META_FILE: &str = "([^"]+)"/.exec(proto)?.[1];
    expect(tsMeta, 'TS 侧表名抽取失配（正本形状变了要同步改本闸）').toBeTruthy();
    expect(rsMeta, 'Rust 侧表名抽取失配').toBeTruthy();
    expect(rsMeta, '两壳的绑定表名分岔').toBe(tsMeta);
    // 壳探测一颗主人（⛔ 三处各写 `__TAURI__`）
    const desktop = read('src/lib/host/desktop.ts');
    expect(desktop).toContain('export function isDesktopShell()');
    for (const p of ['src/app/Home.tsx', 'src/canvas/CanvasApp.tsx', 'src/components/HomeLink.tsx']) {
      const src = read(p);
      expect(src, `${p} 还在自己摸 window.__TAURI__（措辞分家从这里长出来）`).not.toMatch(/window as any\)\.__TAURI__/);
      expect(src).toContain('isDesktopShell');
    }
  });

  // ⑭ R167b 绑定表判据的"一份主人"（§4#19/#20 的修法形状本身也要钉住）。
  //    这一颗问的不是"两边算得对不对"（那归 `shared/bindingsFixtures.json` 那对成对判据：
  //    vitest 与 cargo 各吃同一份文件），而问**这套规则有没有又长出第二份**：
  //    搬进 `shared/` 之后扩展壳⛔ 留私有实现，桌面壳的 Rust 镜像⛔ 改吃不到夹具。
  it('绑定判据只有一份主人，且两壳都吃同一份夹具（⛔ 再长出第三份实现）', () => {
    const files = read('extension/src/sandboxFiles.ts');
    const layer = read('shared/bindingsLayer.ts');
    const witness = read('tests/unit/bindingsLayer.test.ts');
    const fx = JSON.parse(read('shared/bindingsFixtures.json'));
    // 夹具三族都得有内容（空族＝两把尺同时空跑，比⛔ 没有还糟）
    expect(Array.isArray(fx.normalize) && fx.normalize.length, 'normalize 族空').toBeGreaterThanOrEqual(4);
    expect(Array.isArray(fx.write) && fx.write.length, 'write 族空').toBeGreaterThanOrEqual(4);
    expect(Array.isArray(fx.fold) && fx.fold.length, 'fold 族空').toBeGreaterThanOrEqual(4);
    // 两颗消费者都点名同一份夹具（少一边＝那一边的成对判据静默消失）
    expect(proto, 'Rust 臂⛔ 吃夹具（那半壳又变成没人对的镜像）').toContain('bindingsFixtures.json');
    expect(witness, 'TS 臂⛔ 吃夹具').toContain('bindingsFixtures.json');
    // 扩展壳只许 re-export（禁项按"函数声明"这一形打，⛔ 扫到调用点）
    expect(files).toContain('export { normalizePartName, resolveLayerValue, relFrom, dirChain }');
    for (const name of ['normalizePartName', 'resolveLayerValue', 'relFrom', 'dirChain']) {
      expect(files, `sandboxFiles 里又出现一份 ${name} 的私有实现（第二真源）`).not.toMatch(new RegExp(`function ${name}\\(`));
      expect(layer, `判据层⛔ 定义 ${name}`).toContain(`function ${name}`);
    }
    // Rust 两头都接到判据（写＝doc_layer_write，读＝layer_fold），并真的广播 bindingsChanged（§4#20）
    expect(proto).toContain('doc_layer_write(&existing');
    expect(proto).toContain('layer_fold(&mut merged, &rel, b)');
    expect(proto, '写完绑定表⛔ 广播 ⇒ 桌面活画布看不见自己刚写的表（§4#20）').toContain('"op": "bindingsChanged"');
    expect(proto, 'Rust 整段替换的老形状回来（obj["bindings"] = bindings）').not.toContain('obj["bindings"] = bindings;');
    // R169 第四族：「写全配置」的落表计划也住判据层，扩展壳只许调 completePlan（⛔ 再留一份 byName 去重）
    expect(Array.isArray(fx.complete) && fx.complete.length, 'complete 族空').toBeGreaterThanOrEqual(5);
    expect(layer, '判据层⛔ 定义 completePlan').toContain('export function completePlan');
    expect(files, 'sandboxFiles 没吃 completePlan＝落表判断又长回宿主里').toContain('completePlan(docRel, pairs');
    expect(files, 'sandboxFiles 里回来了第二份去重实现（byName）').not.toContain('byName');
    expect(proto, 'Rust⛔ 接 complete_plan（桌面那颗按钮又是哑的）').toContain('complete_plan(&doc_rel');
  });

  // ⑮ R167e 的通用问法升格成尺：**假宿主每多一件能力＝闸门多一处量不到真宿主的缺；每少一件＝画布那段反应从来没被演过**。
  //    R167a 那次（假宿主收到 ready 就无条件推 init）把"开档被拒"凭空盖掉，r164 [10] 臂第一跑就是假绿；
  //    R169 现读到的另一半：假宿主会回 bindingsWritten，而真宿主（Rust）连这颗 op⛔ 认识。
  //    所以这里判**两个方向**：假⊆真（⛔ 让闸门替真宿主吹牛）＋真⊆假（画布对每句出向推送的反应都得有地方演）。
  it('假宿主的出向名册 ⇔ 真宿主（Rust protocol.rs）逐颗相等，两个方向都判', () => {
    const fake = read('tests/_dochost.cjs');
    // 只扫非测试部分：protocol.rs 的测试模块里那些 json! 是**入向**信封样例，把它们当"会发的句子"
    // 就要求假宿主去发 edit/ready ⇒ 这把尺第一次跑就红给自己看。
    // ⚠ 分割标记⛔ 用 `#[cfg(test)]`：文件第 96 行那句注释里就有这五个字符（本批第一跑实测：切出 3955 字符、
    //   抽出 0 颗、两把 Set 空着相等＝假绿）。按**模块名**切，并要求抽到的颗数≥门槛——0 颗必须响。
    const cut = proto.indexOf('mod envelope_tests');
    expect(cut, 'protocol.rs 的测试模块标记不见了（本闸的切法要跟着改）').toBeGreaterThan(0);
    // R193 修：审批那颗的 emit 正主在 approval.rs（R163-C 落地时本尺的抽取源没跟上＝假宿主
    // push/approval 被本尺判"真宿主发不出"——r163c 档自己绿着，这红到 R193 全量复跑才现形）。
    const rust = proto.slice(0, cut) + '\n' + read('src-tauri/src/approval.rs');
    const pair = (kind: string, op: string) => `${kind}/${op}`;
    const emittedByFake = new Set<string>();
    for (const m of fake.matchAll(/emit\(\{\s*vvh:\s*'(\w+)',\s*op:\s*'([\w-]+)'/g)) emittedByFake.add(pair(m[1], m[2]));
    for (const m of fake.matchAll(/sendDoc\('([\w-]+)'\)/g)) emittedByFake.add(pair('doc', m[1]));
    const emittedByRust = new Set<string>();
    for (const m of rust.matchAll(/json!\(\{\s*"vvh":\s*"(\w+)",\s*"op":\s*"([\w-]+)"/g)) emittedByRust.add(pair(m[1], m[2]));
    // 抽取颗数闸门（⛔ 两把 Set 都空着相等＝假绿）
    expect(emittedByFake.size, '假宿主出向 op 抽取颗数＝0（正则失配＝这把尺瞎了）').toBeGreaterThanOrEqual(3);
    expect(emittedByRust.size, 'Rust 出向 op 抽取颗数＝0（protocol.rs 信封形状变了）').toBeGreaterThanOrEqual(4);
    // 只判 doc/push 两支：res 信封（回包）由 RPC 名册尺①管，⛔ 在这里重复一遍
    const outbound = (s: Set<string>) => [...s].filter((k) => k.startsWith('doc/') || k.startsWith('push/')).sort();
    expect(outbound(emittedByFake).filter((o) => !outbound(emittedByRust).includes(o)), '假宿主会发而真宿主发不出（闸门在骗自己）').toEqual([]);
    expect(outbound(emittedByRust).filter((o) => !outbound(emittedByFake).includes(o)), '真宿主会发而假宿主从不演（画布那段反应没证人）').toEqual([]);
  });

  // ⑯ R171（任务 #86）"同一棵工程 ⇒ 同一份清单"的漂移尺。
  //    成对判据（`shared/scanFixtures.json`）量的是**算得对不对**；这一颗量的是**旋钮有没有又分岔**：
  //    三颗数（排除集／深度／帽）在两壳各写一份字面量，改一边不改另一边 ⇒ 夹具那对判据只在一边红，
  //    另一边带着旧规则继续装机。所以这里按**解析出来的值**比，⛔ 拿"两边都含某个字符串"当相等。
  it('盘点三颗旋钮两壳同值，且两壳都真吃同一份夹具（⛔ 第二套遍历规则）', () => {
    const scan = read('shared/projectScan.ts');

    const grab = (src: string, re: RegExp, label: string): RegExpExecArray => {
      const m = re.exec(src);
      expect(m, `解析不到${label}（那一侧的形状变了，本闸的抽取要跟着改）`).not.toBeNull();
      return m!;
    };
    const tsEx = grab(scan, /export const SCAN_EXCLUDE_DIRS[^=]*= \[([^\]]*)\]/, 'TS 的 SCAN_EXCLUDE_DIRS')
      [1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean).sort();
    const rsM = grab(proto, /const SCAN_EXCLUDE_DIRS: \[&str; (\d+)\] = \[([^\]]*)\];/, 'Rust 的 SCAN_EXCLUDE_DIRS');
    const rsEx = rsM[2].split(',').map((s) => s.trim().replace(/^["]|["]$/g, '')).filter(Boolean).sort();
    expect(tsEx.length, 'TS 排除集解析出 0 颗＝尺瞎了').toBeGreaterThanOrEqual(3);
    expect(Number(rsM[1]), 'Rust 数组声明的颗数与实际颗数不符（写镜像时漏了一颗／多了一颗）').toBe(rsEx.length);
    expect(rsEx, '两壳排除集分岔（同一棵工程两份清单）').toEqual(tsEx);

    for (const [label, re, want] of [
      ['SCAN_DEPTH', /export const SCAN_DEPTH = (\d+)/, /const SCAN_DEPTH: u8 = (\d+);/],
      ['SCAN_CAP', /export const SCAN_CAP = (\d+)/, /const SCAN_CAP: usize = (\d+);/],
    ] as const) {
      const tsN = Number(grab(scan, re, `TS 的 ${label}`)[1]);
      const rsN = Number(grab(proto, want, `Rust 的 ${label}`)[1]);
      expect(rsN, `${label} 两壳不同数（TS=${tsN} / Rust=${rsN}）`).toBe(tsN);
      expect(tsN, `${label} 解析成 NaN／0＝这颗旋钮不可能这么小`).toBeGreaterThan(0);
    }

    // 两壳都**真的**吃那份夹具：少一边＝那一边的成对判据静默消失（⑭ 同一条问法）
    expect(proto, 'Rust 臂⛔ 吃 scanFixtures.json（那半壳又变成没人对的镜像）').toContain('scanFixtures.json');
    expect(read('tests/unit/projectScan.test.ts'), 'TS 臂⛔ 吃 scanFixtures.json').toContain('scanFixtures.json');

    // 禁项：遍历规则⛔ 在 Rust 里就地手写一份（R171 的坏形状）。
    // ⚠ TS 那一头的"⛔ 再叫 findFiles"归 `tests/unit/projectScan.test.ts` 的主人尺（它按**非注释行**扫），
    //   本闸⛔ 重复一遍——同一颗尺两处，改形状时只改得动一处。
    expect(proto, 'Rust 的 scan_in 里回来了就地手写的排除集').not.toContain('name != "node_modules"');
    expect(proto, 'Rust 的帽⛔ 用字面量（SCAN_CAP 才是那颗主人）').not.toMatch(/(truncate|len\(\) >=) 200/);
    expect(proto, 'Rust⛔ 走判据层（scan_accept_rel 才是那颗主人）').toContain('scan_accept_rel(&rel, exts)');

    // R172：两颗列表的**回包键**两壳同形（页面那句"共 {n} 份/只列出 {m} 份"要两边都有料可读）。
    // ⚠ 两处坑都是本批台架逼出来的：① 抽取体里⛔ 留注释——我自己那句"页面拿不到 total/truncated…"
    //   让"TS 丢了 total"那一臂恒绿（禁项尺吃到自己注释，同一族第三次）；
    //   ② 切分标记⛔ 假设行尾是 `"`+`\n`——这档文件是 CRLF ⇒ 标记永不命中，抽取越进下一颗 arm 又假绿一次。
    //   所以按**行**切：从那一颗 arm 的起始行往下，遇到下一颗 arm 的起始行就停，注释行一律先跳。
    const armCodeOf = (src: string, startSub: string, armStartRe: RegExp, label: string): string => {
      const lines = src.split(/\r?\n/);
      const i = lines.findIndex((l) => l.includes(startSub));
      expect(i, `${label} 的起始行找不到了（那一头改了写法，本闸的抽取要跟着改）`).toBeGreaterThan(-1);
      const body = lines.slice(i + 1).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
      const stop = body.findIndex((l) => armStartRe.test(l));
      const code = (stop >= 0 ? body.slice(0, stop) : body).join('\n');
      expect(code.length, `${label} 抽出来是空的（抽取失配＝这把尺瞎了）`).toBeGreaterThan(20);
      return code;
    };
    const dispSrc = read('extension/src/dispatch.ts');
    for (const [m, key] of [['listDocs', 'docs'], ['listSources', 'sources']] as const) {
      const tsBody = armCodeOf(dispSrc, `case '${m}':`, /^\s*case '/, `dispatch 的 ${m}`);
      // 同一颗键在两侧**写法不同**：TS 是对象字面量的裸键（`total:`），Rust 是 json! 里的字符串键（`"total"`）。
      // ⛔ 只问"体内有没有这颗词"——`let (items, total, truncated) = …` 那行也含这两个词，M10 就是这么假绿过一次。
      expect(tsBody, `TS 侧 ${m} 没交 total＝首页那句"共几份"只能说谎`).toContain('total:');
      expect(tsBody, `TS 侧 ${m} 没交 truncated＝帽咬了而屏幕上看不出来`).toContain('truncated:');
      expect(tsBody, `TS 侧 ${m} 连列表那颗键都换了名`).toContain(`${key}:`);
      const rsBody = armCodeOf(proto, `"${m}" =>`, /^\s*"[A-Za-z]+" =>/, `Rust 的 ${m}`);
      expect(rsBody, `Rust 侧 ${m} 没交 total（两壳回包分岔＝Home 那一头读到的两颗键有一颗是 undefined）`).toContain('"total"');
      expect(rsBody, `Rust 侧 ${m} 没交 truncated`).toContain('"truncated"');
      expect(rsBody, `Rust 侧 ${m} 连列表那颗键都换了名`).toContain(`"${key}"`);
    }
  });
});
