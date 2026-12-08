/**
 * R161 双壳漂移闸（ PRODUCT_FORM §1.1 / §4#1-10 的"两壳同一套线协议"从口头契约变闸门）：
 * Tauri 的 Rust 端是 TS 宿主的**手写镜像**（protocol.rs↔dispatch.ts、垫片↔webview 信封）。
 * R344（用户硬尺②）后 agent.rs 那半边的 TS 镜像（extension/src/agentRuntime.ts）整颗摘除——
 * 桌面 agent 运行时成**单侧**（分岔登记在① 的 deskOnly 与 rpcReplyFaces 的 diverge），本闸照看桌面那半。
 * vscodeShell 那把锁只管 TS↔TS 两侧，Rust 半边此前无人对账——给宿主加一颗 RPC 而忘补 Rust，桌面壳上就是
 * 静默"按了没反应"。本闸读三份**源码文本**做双向对账（与"名册↔实现体"锁同族思想：⛔ 运行期才炸）。
 * 文件缺失即红（Rust 半边被重构掉也要喊，而不是"扫不到就算绿"）。
 */
import { describe, it, expect, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { VV_SPECS, VV_WRITEABLE } from '../../shared/hostConfig';
import { rustProdDomain } from '../../shared/rustProd';   // R434／#206：生产域那颗主人（R331 那颗剥法换成逐颗抹条目）
import { readLf } from './_readLf';   // R443／#210：读时统一行尾——L719 那颗前瞻 `\n    DesktopTool {` 只假设 LF，行尾责任归这颗主人

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: vi.fn(async () => undefined) }));

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `双壳镜像文件缺席：${p}（Rust 端/垫片被移走＝要么同步改本闸，要么恢复文件）`).toBe(true);
  return readLf(f);
};

describe('双壳漂移闸：Tauri(Rust/垫片) ↔ 扩展壳(TS) 同一张线协议', () => {
  // N2（2026-11-04）：res.searchProject 的语义正本＝桌面 search.rs——九颗常量逐颗同值＋
  // truncatedReason 四因词表同账。改一边必红（⛔ 两壳两种"搜到什么程度"）。
  it('N2 搜索语义同账：search.rs ⇔ toolsDomain 九颗常量同值＋truncatedReason 四因词表', () => {
    const rs = read('src-tauri/src/search.rs');
    const ts = read('extension/src/toolsDomain.ts');
    const pairs: Array<[string, string]> = [
      ['SEARCH_MATCH_CAP', '1000'], ['SEARCH_FILE_CAP', '200'], ['SEARCH_LINE_MATCHES_CAP', '32'],
      ['SEARCH_LINE_CHARS_CAP', '400'], ['SEARCH_QUERY_MAX_CHARS', '512'], ['SEARCH_SCAN_FILES_CAP', '20_000'],
      ['SEARCH_SCAN_BYTES_CAP', '128 * 1024 * 1024'], ['SEARCH_FILE_BYTES_CAP', '2 * 1024 * 1024'], ['SEARCH_DEPTH', '9'],
    ];
    for (const [name, rustVal] of pairs) {
      const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(new RegExp(`${name}[^=]*=[^=]*${esc(rustVal)}`).test(rs), `search.rs 缺 ${name}=${rustVal}`).toBe(true);
      const tsVal = rustVal.replace(/_/g, '');   // TS 侧 20000 无下划线
      expect(new RegExp(`${name}\\s*=\\s*${esc(tsVal)}[^\\d]`).test(ts), `toolsDomain 缺 ${name}=${tsVal}（与 Rust 分家）`).toBe(true);
    }
    for (const w of ['match', 'file', 'scan', 'bytes']) {
      expect(ts.includes(`'${w}'`), `TS 侧 truncatedReason 缺 "${w}"`).toBe(true);
      expect(rs.includes(`"${w}"`), `search.rs 的 truncatedReason 缺 "${w}"`).toBe(true);
    }
    // 回包五键同账（results/matchCount/truncated/truncatedReason/scannedFiles）
    for (const k of ['results', 'matchCount', 'truncated', 'truncatedReason', 'scannedFiles']) {
      expect(ts, `TS 回包缺 ${k}`).toContain(k);
      expect(rs, `search.rs 回包缺 ${k}`).toContain(k);
    }
  });

  const dispatch = read('extension/src/dispatch.ts');
  const proto = read('src-tauri/src/protocol.rs');
  // R331（R326 教训推广）：protocol.rs 全档文本里，`#[cfg(test)]` 自检区会引用同一批字面量——
  // 全档 toContain 时自检文本替生产本体答到＝无牙（臂被摘而钉仍绿，M1 变异单验实锤）。
  // 剥掉自检区再钉（R434／#206：换成 `shared/rustProd.ts` 那颗主人——旧剥法只认首颗标记，
  // 而 `mcpserver.rs` 的自检模块插在文件中间＝后半的生产码整段读没，两格尺因此假红过）。
  const protoProd = rustProdDomain(proto);
  const rsAgent = read('src-tauri/src/agent.rs');
  const rsAgentProd = rustProdDomain(rsAgent);
  const agentHost = read('src/lib/host/agentHost.ts');
  const indexHtml = read('index.html');
  const docHtml = read('doc.html');
  const appHtml = read('app.html');

  // ① 方法集等式：dispatch 的 RPC_METHODS ↔ protocol.rs 的 match "x" => 臂。
  // R344（用户硬尺②）：扩展壳摘除 agent 运行时后两壳名册**有意**差两颗（agentConfig/agentRun 只在桌面）——
  // 分岔登记在此（DESK_ONLY_RPC），⛔ 静默：多差一颗＝红；登记的哪颗桌面不再有＝过期登记也红。
  const DESK_ONLY_RPC = ['agentConfig', 'agentRun'];
  // R368（审查 P0-4）：桌面文件操作族＝**deskLocal**——只长在桌面 vvh_request 臂上，连 shared/apiRequired.json
  // 都⛔ 进（那本册 methods／required 与契约 rpc 面是一张三方等式，required 段的键必须⇔契约标 rpc 的工具，
  // 而本族的契约射程归扩展壳 fs.* 工具＝MCP/tool 线；塞进 required 段＝把那头顶红）。必填/形状由桌面臂内
  // arg_str／arg_str_or 自守（#135 那颗 reader），gate_rpc 对「契约查无此 ref」照旧放行＝桌面私有线。
  // 过期登记两头红：臂摘了登记还在、或登记了臂没有。
  // R386（#202 三栏资源管理器·宿主数据源）添三颗：childrenOf（懒加载一目录）／copyPath（字节级拷贝）／
  // setDocRole（部件角色写 doc meta 表）——同一条 deskLocal 纪律（R368 形）。
  const DESK_LOCAL_RPC = ['createFile', 'createFolder', 'renamePath', 'deletePath', 'childrenOf', 'copyPath', 'setDocRole', 'readAnyText', 'materializeBindings', 'initProject', 'openExamples', 'revealPath', 'revealProjectDir', 'checkConfigText', 'searchInProject', 'replaceInProject', 'undoReplaceBatch', 'termControl', 'clipboardReadText', 'readSources', 'reportWorkbenchContext'];   // W3／R407：绑定固化（扩展壳走命令直调 executeTool，⛔ webview RPC）；W3／R409：.vv 骨架初始化（扩展壳走命令 verilogViz.initProject）；W3／R411：示例画廊落盘（扩展壳走命令 verilogViz.openExamples＋QuickPick）；W3／R412：桌面 reveal 门（扩展壳那颗是 fs.revealInOS 工具→workbench revealFileInOS；桌面⛔ 引 opener 插件也⛔ 动契约——`explorer_select_arg`＋`fx.open_path` 两条腿 R212 就架好了）；R413：打开工程根那一层（MAP#10 那行的名字本身——同一颗腿的**裸路径**形・无实参＝root 归宿主拿）；批次 C1：工程内全文搜索（走树＋匹配全在宿主 search.rs，只回结构化命中；扩展壳的对应物是 workbench 内建搜索，⛔ 经 webview RPC）；P5-5：replaceInProject（替换＝搜索面板的另一半，同一趟走树；写盘走快照网——writeSites 在册 search.rs 那两颗）；P5-7：termControl（集成终端一颗臂全收 op 分派；默认关＝terminal.enabled 闸）；缺陷二：clipboardReadText（宿主席剪贴板读文本一条桥——只 CF_UNICODETEXT；前端右键粘贴链落地后 vscodeShell 名册随它同步）；2026-11-08 性能批①：readSources（批量读源一枪 N 颗——闭包引擎 readText 串行 await＝N 枪 × p50 9.8ms 纯回路；逐颗折叠 ⛔ 整批毙。deskLocal 上桌：它注定成对，但 DESK_ONLY 那张四联册的第四联在 extension/src——越域红线⛔ 踩；扩展线收编时同批迁册：本清单摘、apiRequired 三段＋契约 host.readSources ＋两格 DESK_ONLY 同批进）；R441／#205：工作台上下文上行（sys.ctxSnapshot 三面交真相——webview 随 dockview 事件防抖推、宿主进程级槽收；扩展壳对应面＝vscode API 直读 toolsDomain.ts ⛔ webview RPC）
  // R501（wb37 §1 修法 2）：undoReplaceBatch＝全换的宿主侧撤销——前端撤销快照只建在搜索展示列
  //（200 帽折头）⇒ 大工程撤销必漏档；且快照 KEEP=20 的大批在替换途中就剪掉前头档的写前槽。
  // 修＝替换逐档把写前字节存进撤销包（.vv/undo-batch/<id>/<rel>——⛔ 受 KEEP 剪枝），这颗臂
  // 按回包 batchId 逐档盖回（盖回这枪自己走网＝撤销错了还能再退；写点＝writeSites search.rs#2）。
  const roster = [...(dispatch.match(/export const RPC_METHODS = \[([\s\S]*?)\] as const;/)?.[1] ?? '').matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]);
  expect(roster.length, 'dispatch 名册抽取失败（正则失配＝闸瞎）').toBeGreaterThanOrEqual(10);
  const rustArms = [...(proto.match(/match method \{([\s\S]*?)\n {4}\}/)?.[1] ?? '').matchAll(/"([a-zA-Z]+)" =>/g)].map((m) => m[1]);
  expect(rustArms.length, 'protocol.rs 方法臂抽取失败（match 形状变了要同步改本闸）').toBeGreaterThanOrEqual(10);
  it('RPC 方法集等式：扩展名册 ⊆ Rust 臂，差额恰＝登记在案的两颗（R344）', () => {
    expect(rustArms.filter((m) => !roster.includes(m) && !DESK_ONLY_RPC.includes(m) && !DESK_LOCAL_RPC.includes(m)), 'Rust 多出的臂（未登记＝扩展壳静默失联）').toEqual([]);
    expect(roster.filter((m) => !rustArms.includes(m)), 'Rust 漏填的 RPC').toEqual([]);
    expect(DESK_ONLY_RPC.filter((m) => !rustArms.includes(m)), '登记的 deskOnly 不在桌面臂上＝过期登记（该销账）').toEqual([]);
    expect(roster.filter((m) => DESK_ONLY_RPC.includes(m)), 'deskOnly 那两颗又回到了扩展名册＝登记过期（该销账）').toEqual([]);
    expect(DESK_LOCAL_RPC.filter((m) => !rustArms.includes(m)), '登记的 deskLocal 不在桌面臂上＝过期登记（该销账）').toEqual([]);
  });

  // ①-b（R163-A）：必填闸的共享真相——apiRequired.json ↔ dispatch RPC_SCHEMAS.required 逐颗相等（缺＝桌面闸看假册）。
  // R344：apiRequired.json **不动**（24 颗全保——桌面 protocol.rs/gates.rs 的 include_str! 消费链要吃满），
  // 扩展名册 22 颗 ⊆ fixture 24 颗，差额恰＝DESK_ONLY_RPC 那两颗（fixture 里留着喂桌面）。
  const reqFixtures = JSON.parse(read('shared/apiRequired.json'));
  it('fixture 必填表 ⊇ RPC_SCHEMAS.required 逐颗相等（R163-A；名册颗数同钉；差额＝deskOnly 登记）', () => {
    expect(roster.length, '扩展名册颗数（R163-A 17＝写正文；R163-C 18＝审批回执；R195 19＝姿态读数；R202 20＝编译留档；R203 21＝就地改设置；R212 22＝一键开目录；R289 23＝版本清单；R289 24＝退回一版；R344 22＝扩展壳摘除 agent 运行时）').toBe(22);
    expect([...reqFixtures.methods].sort(), 'fixture 名册 vs dispatch 名册∪deskOnly 分家').toEqual([...roster, ...DESK_ONLY_RPC].sort());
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
    // R344 反向钉：deskOnly 那两颗的 schema 条目随臂一起摘（留一颗死 schema＝养瞎闸——名册里没有的方法永远轮不到被问）。
    for (const m of DESK_ONLY_RPC) {
      expect(seg, m + ' 的 RPC_SCHEMAS 死条目还在＝臂摘了 schema 没摘').not.toContain('\n  ' + m + ': {');
    }
  });

  // ①-c（R163-A；R386 改判；2026-11-04 松绑再判）：跳目录/帽两颗仍与 TS 正本同值（pathFixtures 同法成对判；Rust 抄⛔ 走样）。
  // ⚠ 射程白名单的两次死刑：R386 撤桌面侧（统一文件栏任意文本可编辑）；2026-11-04 用户拍板
  // 「项目内默认允许、不受 MCP 限制」撤扩展壳工具侧（toolsFs 的 SOURCE_WRITE_EXT 同日摘除）。
  // 本格＝双向反复活钉：两侧都不许再长回来（长回来＝松绑被绕过）。
  it('R163-A 写正文镜像两颗同值（SCAN_EXCLUDE_DIRS·TEXT_WRITE_CAP）＋射程白名单两侧已撤（反复活钉）', () => {
    const toolsFsSrc = read('extension/src/toolsFs.ts');
    expect(toolsFsSrc, '扩展壳写面射程白名单复活＝2026-11-04 松绑被绕过（工程内任意文本可写）').not.toContain('SOURCE_WRITE_EXT');
    const rsExts = /const SOURCE_WRITE_EXT[^=]*=/.exec(proto);
    expect(rsExts, '桌面写面又长出射程白名单＝R386 撤除被绕过（域界保护已转移给 readSource/listSources 的域过滤）').toBe(null);
    expect(protoProd, 'Rust 生产域里 SOURCE_WRITE_EXT 字面回来了＝白名单换了个名字继续设防').not.toContain('SOURCE_WRITE_EXT');
    const ps = read('shared/projectScan.ts');
    let mres = /export const SCAN_EXCLUDE_DIRS[^=]*= \[([^\]]*)\]/.exec(ps);
    expect(mres !== null, 'projectScan 跳目录正本抽不到').toBe(true);
    const tsSkip = mres![1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
    const rsSkip = /const SCAN_EXCLUDE_DIRS: \[[^\]]*\] = \[([^\]]*)\]/.exec(proto);
    expect(rsSkip, 'Rust ⛔ SCAN_EXCLUDE_DIRS 镜像').not.toBe(null);
    expect(rsSkip![1].split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean).sort(), 'Rust 跳目录分家').toEqual(tsSkip);
    // R474：写面完整性集两壳同值（TS 正本 projectScan.INTEGRITY_DIRS ⇄ Rust protocol.INTEGRITY_DIRS）——
    // 漂移＝同一落点两壳一拒一放（差分台 excluded 场景真差的根）。
    let im = /export const INTEGRITY_DIRS[^=]*= \[([^\]]*)\]/.exec(ps);
    expect(im !== null, 'projectScan 完整性正本抽不到（R474）').toBe(true);
    const tsInteg = im![1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
    const rsInteg = /const INTEGRITY_DIRS: \[[^\]]*\] = \[([^\]]*)\]/.exec(proto);
    expect(rsInteg, 'Rust ⛔ INTEGRITY_DIRS 镜像（R474）').not.toBe(null);
    expect(rsInteg![1].split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean).sort(), 'Rust 完整性集分家（R474）').toEqual(tsInteg);
    let cap = /const TEXT_WRITE_CAP = (\d+) \* (\d+)/.exec(toolsFsSrc);
    expect(cap !== null, 'toolsFs 帽抽不到').toBe(true);
    const tsCap = Number(cap![1]) * Number(cap![2]);
    const rsCap = /const TEXT_WRITE_CAP: u64 = (\d+) \* (\d+)/.exec(proto);
    expect(rsCap, 'Rust ⛔ TEXT_WRITE_CAP 镜像').not.toBe(null);
    expect(Number(rsCap![1]) * Number(rsCap![2]), 'Rust 写帽分家').toBe(tsCap);
  });

  // ①-f（R200／#139）：起外部进程那颗**可执行文件的来路**。R344（用户硬尺②）后扩展壳⛔ 再起 agent 后端
  // （外部 agent 经 MCP 桥接入＝硬尺①），这颗尺变**桌面单侧**：桌面壳⛔ "工作区信任"可借，所以把
  // "线上传可执行文件"这条路关掉：表定死三颗，覆盖只走机器本地环境变量。
  // 为什么只有静态对账抓得到：这颗的坏形状是"一边改了键名/一边还留着读 config.command"——跑得通、测得出绿，
  // 只是某一发 RPC 能起任意进程，而那种事⛔ 会在任何一次功能测试里现形。
  it('agent 可执行文件的来路：桌面固定表 + env，⛔ 从线上来（R200／#139；R344 扩展壳不再起后端）', () => {
    // 两颗**外部 CLI** 的覆盖键必须逐字在场（换 aider/claude 的安装路径是同一句话，按文档设了没生效）。
    for (const k of ['VV_AIDER_BIN', 'VV_CLAUDE_BIN']) {
      expect(rsAgent, `桌面壳⛔ 认得 ${k}＝覆盖键分家`).toContain(k);
    }
    // ⚠ 一颗**有意的不对称**（登记在此而⛔ 抹平）：外部 CLI 两颗同键名，mock 那颗运行时不同——
    // 桌面壳⛔ 等价物，只能退 `VV_NODE`／PATH 里的 node。
    expect(rsAgent, '桌面壳的 mock 表里少了 ("VV_NODE", "node")＝打包壳 PATH 不可赌那句没人管了').toContain('("VV_NODE", "node")');
    // 钉调用点（⛔ 只比表：表在而调用点折回线上实参＝闸没了，正是本批之前的那副脸）
    expect(rsAgent, '桌面又出现 `cfg.command`＝线上来的一颗可执行文件又活了').not.toMatch(/cfg\.command/);
    // R344 回归禁项：扩展壳 agent 运行时整颗摘除——那颗「拒线上可执行文件才说得出替代路」的臂（旧
    // `if (cfgIn.command !== undefined)`）随臂一起走了；谁把 runtime 臂搬回来＝这两条当场红。
    expect(dispatch, '扩展壳 dispatch 又在起 agent 后端（R344 摘除被绕过）').not.toContain('cfgIn');
    const extMain = read('extension/src/extension.ts');
    expect(extMain, '扩展壳又 import 起了 agent 运行时（R344 摘除被绕过）').not.toContain("from './agentRuntime'");
    expect(dispatch, '扩展壳 dispatch 又 import 起了 agent 运行时（R344 摘除被绕过）').not.toContain("from './agentRuntime'");
  });
  // ①-e（R200／#138 的第三对）：`readAudit` 那两颗帽。两颗数一直对齐，而⛔ 一颗尺——
  // 本项为这族记过的脸就是"改一边另一边不会红"（`mcpserver.rs` 文件头那句"帽 500 与契约/扩展壳的 200 分家"
  // 是上一次真分家的读数）。⇒ 现在两边都收成**有名字的常数**，本闸只问等式与"⛔ 再折回字面量串"。
  it('readAudit 的帽与缺省两壳同数（改一边要当场红，R200／#138）', () => {
    const domain = read('extension/src/toolsDomain.ts');
    const bridge = read('src-tauri/src/mcpserver.rs');
    const tsCap = Number(/const AUDIT_CAP = (\d+);/.exec(domain)?.[1] ?? NaN);
    const tsDefault = Number(/const AUDIT_LIMIT_DEFAULT = (\d+);/.exec(domain)?.[1] ?? NaN);
    const rsCap = Number(/const AUDIT_LIMIT_CAP: u64 = (\d+);/.exec(bridge)?.[1] ?? NaN);
    const rsDefault = Number(/const AUDIT_LIMIT_DEFAULT: u64 = (\d+);/.exec(bridge)?.[1] ?? NaN);
    // 先证"抽到了"（⛔ 拿抽不到当绿）：NaN 与 0 都过不了这一档。
    expect(tsCap, '扩展壳 AUDIT_CAP 抽不到＝这颗尺瞎了').toBeGreaterThan(0);
    expect(tsDefault, '扩展壳 AUDIT_LIMIT_DEFAULT 抽不到＝同上').toBeGreaterThan(0);
    expect(rsCap, '桌面 AUDIT_LIMIT_CAP 抽不到＝那颗帽又回字面量串了').toBeGreaterThan(0);
    expect(rsDefault, '桌面 AUDIT_LIMIT_DEFAULT 抽不到＝同上').toBeGreaterThan(0);
    expect(rsCap, `readAudit 帽两壳分家：Rust=${rsCap} TS=${tsCap}`).toBe(tsCap);
    expect(rsDefault, `readAudit 缺省两壳分家：Rust=${rsDefault} TS=${tsDefault}`).toBe(tsDefault);
    // 钉调用点整行字面量（⛔ 只比常数表：表对了而调用点折回字面量＝先例 #137 那副脸）。
    expect(bridge, 'Rust 的 clamp 又吃字面量＝常数成死码').toContain('clamp(1, AUDIT_LIMIT_CAP)');
    expect(domain, 'TS 的缺省又吃字面量＝常数成死码').toContain('rawLimit ?? AUDIT_LIMIT_DEFAULT');
  });
  // ①-e2（2026-11-07 双壳行为差扫查）：审批「人那边」的帽两壳同数——桌面 540s fail-closed（R167d 修过），
  // 扩展壳 modal 曾永久挂（人 600s 后点「允许」＝agent 早已超时丢包而写面真落盘＝同款洞敞着）。
  // 本格钉：两颗常数同数（TS 毫秒＝Rust 秒×1000）＋调用点真吃它（⛔ 常数成死码）＋帽必须小于桥客户端的 600s
  // （人那边的帽 ⊂ agent 那边的帽＝永远壳先出结论，agent 必拿到下落）。
  it('审批帽两壳同数（540s）且 ⊂ 桥客户端帽 600s（R167d 同族：弹窗挂屏骗人⛔ 复刻）', () => {
    const registry = read('extension/src/toolRegistry.ts');
    const approval = read('src-tauri/src/approval.rs');
    const tsMs = Number(/APPROVAL_TIMEOUT_MS = ([\d_]+);/.exec(registry)?.[1].replace(/_/g, '') ?? NaN);
    const rsSecs = Number(/APPROVAL_TIMEOUT_SECS: u64 = (\d+);/.exec(approval)?.[1] ?? NaN);
    expect(tsMs, '扩展壳 APPROVAL_TIMEOUT_MS 抽不到＝帽被摘了（modal 回到永久挂）').toBeGreaterThan(0);
    expect(rsSecs, '桌面 APPROVAL_TIMEOUT_SECS 抽不到＝这颗尺瞎了').toBeGreaterThan(0);
    expect(tsMs, `审批帽两壳分家：扩展壳 ${tsMs}ms ⇔ 桌面 ${rsSecs}s`).toBe(rsSecs * 1000);
    expect(registry, 'TS 常数没被吃（死码）').toContain('approvalDeadline = Date.now() + APPROVAL_TIMEOUT_MS');
    expect(registry, '超时下落句两壳同词 fail-closed').toContain('fail-closed');
    // 壳帽必须 ⊂ 桥客户端审批帽（600s＝mcp-server.cjs 的 HITL 分档 10 分钟；不等式的另一头由 Rust
    // approval.rs 的「agent_ms > APPROVAL_TIMEOUT_SECS * 1000」钉着，本格只钉本壳一侧）。
    expect(tsMs, `壳帽 ${tsMs}ms 必须 ⊂ 桥客户端审批帽 600000ms（人先答完，agent 才拿得到）`).toBeLessThan(600_000);
  });
  // ①-e3（2026-11-07 双壳行为差扫查）：user.* 沙箱 wall-clock 帽两壳同数（5s）＋超时拒单句同文——
  // 此前只有 Rust 头注一句「与扩展壳同值」，无尺：改一边另一边不红＝同族的老病（readAudit 帽那一族）。
  it('user.* 沙箱超时帽两壳同数（5000ms）＋拒单句同文', () => {
    const ts = read('extension/src/userTools.ts');
    const rs = read('src-tauri/src/user_tools.rs');
    const tsMs = Number(/USER_TOOL_TIMEOUT_MS = (\d+);/.exec(ts)?.[1] ?? NaN);
    const rsMs = Number(/USER_TOOL_TIMEOUT_MS: u64 = (\d+);/.exec(rs)?.[1] ?? NaN);
    expect(tsMs, '扩展壳 USER_TOOL_TIMEOUT_MS 抽不到＝帽回字面量串了').toBeGreaterThan(0);
    expect(rsMs, '桌面 USER_TOOL_TIMEOUT_MS 抽不到＝同上').toBeGreaterThan(0);
    expect(tsMs, `user.* 沙箱帽两壳分家：扩展壳 ${tsMs}ms ⇔ 桌面 ${rsMs}ms`).toBe(rsMs);
    // 拒单句同文（两壳同一句「脚本跑超 Nms 帽（沙箱同一颗闸）」——N 各自插值，模板逐字同）
    expect(ts, '扩展壳超时句模板变了').toContain('脚本跑超 ${USER_TOOL_TIMEOUT_MS}ms 帽（沙箱同一颗闸）');
    expect(rs, '桌面超时句模板与扩展壳分家').toContain('脚本跑超 {USER_TOOL_TIMEOUT_MS}ms 帽（沙箱同一颗闸）');
  });
  // ①-e4（2026-11-07 双壳行为差扫查）：sys.exec 三颗护栏数两壳同数——超时 120s・输出头/尾各 4096 字。
  // 同族老病：此前只活在两份注释/description 里（同一句文案两壳倒是同文），数本身无尺。
  it('sys.exec 三颗护栏数两壳同数（120s・头 4096・尾 4096）', () => {
    const ts = read('extension/src/toolsShell.ts');
    const rs = read('src-tauri/src/mcpserver.rs');
    const tsTimeout = Number(/TIMEOUT_MS = (\d[\d_]*);/.exec(ts)?.[1].replace(/_/g, '') ?? NaN);
    const rsTimeout = Number(/let deadline = std::time::Duration::from_secs\((\d+)\);/.exec(rs)?.[1] ?? NaN);
    const tsHead = Number(/HEAD_CAP = (\d+);/.exec(ts)?.[1] ?? NaN);
    const tsTail = Number(/TAIL_CAP = (\d+);/.exec(ts)?.[1] ?? NaN);
    expect(tsTimeout, '扩展壳 TIMEOUT_MS 抽不到＝这颗尺瞎了').toBeGreaterThan(0);
    expect(rsTimeout, '桌面 deadline 行的 from_secs 抽不到＝超时臂换形了（本格要同步改锚）').toBeGreaterThan(0);
    expect(tsTimeout, `sys.exec 超时两壳分家：扩展壳 ${tsTimeout}ms ⇔ 桌面 ${rsTimeout}s`).toBe(rsTimeout * 1000);
    // 桌面帽是截断臂里的字面量（`ch[..4096]`／`ch[ch.len() - 4096..]`）——锚那两行整形，⛔ 全文数 4096（会中别家）。
    expect(tsHead, '扩展壳 HEAD_CAP 抽不到').toBeGreaterThan(0);
    expect(tsTail, '扩展壳 TAIL_CAP 抽不到').toBeGreaterThan(0);
    const rsHead = Number(/ch\[\.\.(\d+)\]/.exec(rs)?.[1] ?? NaN);
    const rsTail = Number(/ch\[ch\.len\(\) - (\d+)\.\.\]/.exec(rs)?.[1] ?? NaN);
    expect(rsHead, '桌面截断臂头帽字面量抽不到＝换形了').toBeGreaterThan(0);
    expect(rsTail, '桌面截断臂尾帽字面量抽不到＝换形了').toBeGreaterThan(0);
    expect(tsHead, `输出头帽两壳分家：扩展壳 ${tsHead} ⇔ 桌面 ${rsHead}`).toBe(rsHead);
    expect(tsTail, `输出尾帽两壳分家：扩展壳 ${tsTail} ⇔ 桌面 ${rsTail}`).toBe(rsTail);
    // 已登记行为差（2026-11-07 扫查，⛔ 在本格静默修）：截断计数单位——扩展壳按 JS length（UTF-16 码元），
    // 桌面按 chars（Unicode 码点）；含代理对（emoji 族）的输出两壳截断点分岔。句面差、不断安全，登记录在此；
    // 谁要对齐＝同批把两侧的 cap 单位与本案注释一起改，⛔ 只动一侧。
    expect(ts, '扩展壳截断单位注释被摘＝这颗登记丢了').toContain('s.length <= HEAD_CAP + TAIL_CAP');
  });
  // ①-e5（2026-11-07 双壳行为差扫查）：灾难级黑名单两壳同清单同结构——安全面。单侧行为格两壳各有
  // （extensionHost ②／mcpserver cargo 格），跨壳对账此前只有「正本／逐字镜像」两句注释。本格钉：
  // 三颗脸句同词・env 词表同・「等值（盘符根/主目录根）vs 前缀（系统目录族）」的判定结构两壳同形。
  it('灾难黑名单两壳同清单同结构（安全面跨壳对账）', () => {
    const ts = read('extension/src/toolRegistry.ts');
    const rs = read('src-tauri/src/mcpserver.rs');
    for (const face of ['盘符根本身', '用户主目录根本身', '系统目录']) {
      expect(ts, `扩展壳黑名单缺「${face}」那句`).toContain(face);
      expect(rs, `桌面黑名单缺「${face}」那句`).toContain(face);
    }
    // env 词表同：SystemRoot／ProgramFiles／ProgramFiles(x86)——单边加词＝同一目标一壳拦一壳放
    // （两壳引用形不同：TS 吃 `process.env.X`，Rust 吃 `std::env::var("X")`——按各自主人的真形抽）
    for (const key of ['SystemRoot', 'ProgramFiles', 'ProgramFiles(x86)']) {
      expect(ts, `扩展壳 env 词表缺 ${key}`).toContain(key === 'ProgramFiles(x86)' ? `process.env['${key}']` : `process.env.${key}`);
      expect(rs, `桌面 env 词表缺 ${key}`).toContain(`"${key}"`);
    }
    // 判定结构同形：等值（lower === 目标）＋前缀（startsWith(目标 + '/')）两壳同款——
    // 锚两壳各自的那颗组合判据（⛔ 抄整行＝脆；抽结构词）。
    expect(ts, '扩展壳「等值∨在其之下」结构变了').toMatch(/lower === rl \|\| lower\.startsWith\(rl \+ '\/'\)/);
    expect(rs, '桌面「等值∨在其之下」结构变了').toMatch(/lower == rl \|\| lower\.starts_with\(&format!\("\{rl\}\/"\)\)/);
    // 盘符根只挡等值（⛔ 前缀：D:/ 整盘拒＝D:/p 工程根本身就进黑名单）——两壳都是等值判
    expect(ts, '扩展壳盘符根判定换形（/^[a-zA-Z]:$/ 等值正则）').toContain('/^[a-zA-Z]:$/.test(norm)');
    expect(rs, '桌面盘符根判定换形（len==2 等值）').toMatch(/norm\.len\(\) == 2\s*&& norm\.as_bytes\(\)\[1\] == b':'/);
  });
  // ①-e6（2026-11-07 双壳行为差扫查）：graph.read 三帽两壳同数——cells 20000／links 40000／回包 65536。
  // 内核是 shared 主人⇔Rust 逐颗镜像（protocol.rs::graph_read_reply），字面量两份写——超帽=TOO_LARGE 的
  // 时机两壳分岔的话，同一张图一壳读得出、一壳拒。N2（search 九常量）同款版型。
  it('graph.read 三帽两壳同数（cells/links/回包）', () => {
    const gm = read('shared/graphModel.ts');
    const rs = read('src-tauri/src/protocol.rs');
    const pairs: Array<[string, RegExp, RegExp]> = [
      ['cells', /GRAPH_CELL_CAP = (\d+);/, /CELL_CAP: usize = (\d+);/],
      ['links', /GRAPH_LINK_CAP = (\d+);/, /LINK_CAP: usize = (\d+);/],
      ['reply', /GRAPH_REPLY_CAP = (\d+);/, /REPLY_CAP: usize = (\d+);/],
    ];
    for (const [name, tsRe, rsRe] of pairs) {
      const tsCap = Number(tsRe.exec(gm)?.[1] ?? NaN);
      const rsCap = Number(rsRe.exec(rs)?.[1] ?? NaN);
      expect(tsCap, `shared/graphModel 的 ${name} 帽抽不到＝回字面量串或改名了`).toBeGreaterThan(0);
      expect(rsCap, `protocol.rs 的 ${name} 帽抽不到＝镜像那份换形了（本格同步改锚）`).toBeGreaterThan(0);
      expect(tsCap, `graph.read ${name} 帽两壳分家：shared=${tsCap} ⇔ Rust=${rsCap}（同一张图一壳读得出一壳拒）`).toBe(rsCap);
    }
    // 帽不是死码：两侧都得真吃（shared 的 GraphTooLarge 抛点／Rust 的帽判臂）
    expect((gm.match(/GRAPH_CELL_CAP/g) ?? []).length, 'shared 侧帽只在声明处出现＝死码').toBeGreaterThan(2);
    expect((rs.match(/CELL_CAP/g) ?? []).length, 'Rust 侧帽只在声明处出现＝死码').toBeGreaterThan(1);
  });
  // ①-e7（2026-11-07 双壳行为差扫查）：graph.cone／graph.paths 深度与条数帽两壳同数——
  // shared 常量化（CONE_DEPTH_CAP／PATHS_DEPTH_CAP／PATHS_MAX_CAP），Rust 侧是判臂/调用点的**字面量**
  // （cone 错误句「0..64」、read_cap("maxPaths",…,32)／("maxDepth",…,64)）——字面量那份最容易漂。
  it('graph.cone/paths 深度与条数帽两壳同数（64/64/32）', () => {
    const ga = read('shared/graphAnalysis.ts');
    const rs = read('src-tauri/src/protocol.rs');
    const coneCap = Number(/CONE_DEPTH_CAP = (\d+);/.exec(ga)?.[1] ?? NaN);
    const pathsDepth = Number(/PATHS_DEPTH_CAP = (\d+);/.exec(ga)?.[1] ?? NaN);
    const pathsMax = Number(/PATHS_MAX_CAP = (\d+);/.exec(ga)?.[1] ?? NaN);
    expect(coneCap, 'CONE_DEPTH_CAP 抽不到').toBeGreaterThan(0);
    expect(pathsDepth, 'PATHS_DEPTH_CAP 抽不到').toBeGreaterThan(0);
    expect(pathsMax, 'PATHS_MAX_CAP 抽不到').toBeGreaterThan(0);
    // Rust 侧锚：cone 错误句的「0..N」＋read_cap 两行调用点的帽字面量
    const rsCone = Number(/graph\.cone 的 depth 要是 0\.\.(\d+) 的整数/.exec(rs)?.[1] ?? NaN);
    const rsPathsMax = Number(/read_cap\("maxPaths", "maxPaths", (\d+)\)/.exec(rs)?.[1] ?? NaN);
    const rsPathsDepth = Number(/read_cap\("maxDepth", "maxDepth", (\d+)\)/.exec(rs)?.[1] ?? NaN);
    expect(rsCone, 'Rust cone 错误句的「0..N」抽不到＝字面量换形了').toBeGreaterThan(0);
    expect(rsPathsMax, 'Rust maxPaths 帽字面量抽不到').toBeGreaterThan(0);
    expect(rsPathsDepth, 'Rust maxDepth 帽字面量抽不到').toBeGreaterThan(0);
    expect(rsCone, `cone 深度帽两壳分家：shared=${coneCap} ⇔ Rust=${rsCone}`).toBe(coneCap);
    expect(rsPathsDepth, `paths 深度帽两壳分家：shared=${pathsDepth} ⇔ Rust=${rsPathsDepth}`).toBe(pathsDepth);
    expect(rsPathsMax, `paths 条数帽两壳分家：shared=${pathsMax} ⇔ Rust=${rsPathsMax}`).toBe(pathsMax);
    // hierarchy 同款（同格顺手钉——HIER_DEPTH_CAP=8 两壳各一份）
    const gh = read('shared/graphHierarchy.ts');
    const tsHier = Number(/HIER_DEPTH_CAP = (\d+);/.exec(gh)?.[1] ?? NaN);
    const rsHier = Number(/HIER_DEPTH_CAP: i64 = (\d+);/.exec(rs)?.[1] ?? NaN);
    expect(tsHier, 'shared HIER_DEPTH_CAP 抽不到').toBeGreaterThan(0);
    expect(rsHier, 'Rust HIER_DEPTH_CAP 抽不到').toBeGreaterThan(0);
    expect(tsHier, `hierarchy 深度帽两壳分家：shared=${tsHier} ⇔ Rust=${rsHier}`).toBe(rsHier);
  });
  // ①-e8（2026-11-07 双壳行为差扫查）：审计账行顶层键集两壳同套——账是审计面（configHash 那次
  // 「只在名册在场」的事故族）。note 的条件性**登记在案⛔ 本格裁**：桌面头注写 `[/note]`（条件）、
  // 桌面实现 `"note": note.unwrap_or("")`（恒在）、扩展壳 `...(p.note ? {note} : {})`（条件）——
  // 三方两票条件一票恒在，统一方向要两壳同批（⛔ 本侧单改＝账行键集静漂）。
  it('审计账行顶层键集两壳同套（11 颗；note 条件性登记⛔ 单边裁）', () => {
    const tsAudit = read('extension/src/apiAudit.ts');
    const rsAudit = read('src-tauri/src/audit.rs');
    const KEYS = ['ts', 'traceId', 'tool', 'ref', 'subject', 'channel', 'verdict', 'ms', 'argsDigest', 'configHash', 'note'];
    const tsBody = /interface AuditLine \{([\s\S]*?)\}/.exec(tsAudit)?.[1] ?? '';
    expect(tsBody, 'AuditLine 接口抽不到＝换形了（本格同步改锚）').not.toBe('');
    for (const k of KEYS) {
      expect(tsBody, `扩展壳账行缺 ${k}`).toContain(`${k}`);
      expect(rsAudit, `桌面账行缺 ${k}（json! 那颗字面键）`).toContain(`"${k}"`);
    }
    // note 条件性三方现状钉（⛔ 谁单边改了哪一票＝本格红＝逼到同批对齐那桌上去）
    expect(rsAudit, '桌面 note 实现不再是恒在形（unwrap_or("")）＝条件性投票变了，来对账').toContain('note.unwrap_or("")');
    expect(tsAudit, '扩展壳 note 不再是条件在场形＝条件性投票变了，来对账').toContain('...(p.note ? { note: String(p.note) } : {})');
    expect(rsAudit, '桌面头注的 [/note] 条件标注被摘＝登记丢了').toContain('[/note]');
  });

  // ①-e9（2026-11-07 行为差扫查续）：MCP 信封两字段的归一两壳同语义——
  //   · id **verbatim** 回声（串 id 逐字／数字 0 照回／缺省＝null）：agent 按 id 对号收包，改写＝那发挂起到超时。
  //   · args 非对象归 {}（数组/null/标量一视同仁）：两边各归各的、归不一致＝同一枪两壳两种实参形状。
  // 行为钉＝mcpBridge E13（扩展壳 id 回声）；本格＝源文本对账（桌面翼行为格归 cargo，台账移交口径同族）。
  it('MCP 信封 id 回声与 args 归一两壳同语义', () => {
    const bridge = read('extension/src/mcpBridge.ts');
    const rs = read('src-tauri/src/mcpserver.rs');
    expect(bridge, '扩展壳 id 回声不再是「id ?? null」verbatim 形').toContain('id: id ?? null');
    expect(rs, '桌面 id 回声不再是「get cloned unwrap_or(Null)」verbatim 形').toContain('req.get("id").cloned().unwrap_or(Value::Null)');
    expect(bridge, '扩展壳 args 归一丢了数组排除（数组＝非对象实参，⛔ 递下去）').toContain('!Array.isArray(req!.args)');
    expect(rs, '桌面 args 归一不再是 is_object 闸（数组/null/标量⇒{}）').toContain('if args.is_object() { args } else { json!({}) }');
  });

  // ①-e10（2026-11-07 行为差扫查）：跳目录闸（排除集目录⛔ 写族落笔）的**臂集**两壳同账——
  // 行为钉＝mcpBridge E18/E19/E19b（八臂真打）；本格＝臂数源文本对账：哪壳多收一颗工具的闸而另一边没补＝当场红。
  // 扩展壳三颗落点：toolsFs 六臂直调 refuseExcludedDirsRel（rename×2/move×2/delete×2/duplicate×2/import×1＝9 处）＋
  // examples create 族三帮手各一道（assertNotExcludedDirs×3）；桌面 10 处（八臂，rename/move 各双查）。
  it('跳目录闸臂集两壳同账（写族八工具，臂数对账）', () => {
    const toolsFs = read('extension/src/toolsFs.ts');
    const examples = read('extension/src/examples.ts');
    const rs = read('src-tauri/src/mcpserver.rs');
    const count = (src: string, needle: string): number => src.split(needle).length - 1;
    expect(count(toolsFs, 'refuseExcludedDirsRel('), 'toolsFs 直调臂数变了（加闸/摘闸要两壳同批＋同步本数）').toBe(10);  // R456：fs.import 补「拼接后完整落点」逐源预检 1 臂
    expect(count(examples, 'assertNotExcludedDirs('), 'create 族帮手闸数变了').toBe(4);   // 定义 1＋调用 3
    expect(count(rs, 'refuse_excluded_dirs('), '桌面闸臂数变了（⛔ 含 protocol.rs 的定义——本数只数 mcpserver.rs 的调用）').toBe(11);  // R456：fs.import 同批补 1 臂
    // 判据主人两壳各一颗在场（TS＝shared/projectScan.excludedDirHit；Rust＝protocol::refuse_excluded_dirs）
    expect(read('shared/projectScan.ts'), 'TS 判据主人缺席').toContain('export function excludedDirHit');
    expect(read('src-tauri/src/protocol.rs'), 'Rust 判据主人缺席').toContain('pub(crate) fn refuse_excluded_dirs');
  });

  // ①-e11（R502 A1 行为差扫查）：画布回执帽两壳同数（5000ms）——sim.* 六颗的回程路。宿主 push
  // canvasCmd 给活画布、画布执行完回 canvasAck；两壳各自的等待表（扩展 canvasAck.ts×桌面 canvas_ack.rs）
  // 到点必出结论（TOOL_TIMEOUT ⛮ 永久挂——R167d「人那边永久挂」那族的回执版）。本格钉：
  // 两颗常数同数＋两侧调用点真吃它（⛔ 常数成死码）。
  it('画布回执帽两壳同数（5000ms）＋调用点真吃（R502 A1：sim.* 回程路）', () => {
    const ts = read('extension/src/canvasAck.ts');
    const rs = read('src-tauri/src/canvas_ack.rs');
    const tsMs = Number(/ACK_TIMEOUT_MS = (\d+);/.exec(ts)?.[1] ?? NaN);
    const rsMs = Number(/CANVAS_ACK_TIMEOUT_MS: u64 = (\d+);/.exec(rs)?.[1] ?? NaN);
    expect(tsMs, '扩展壳 ACK_TIMEOUT_MS 抽不到＝帽回字面量串了').toBeGreaterThan(0);
    expect(rsMs, '桌面 CANVAS_ACK_TIMEOUT_MS 抽不到＝同上').toBeGreaterThan(0);
    expect(tsMs, `画布回执帽两壳分家：扩展壳 ${tsMs}ms ⇔ 桌面 ${rsMs}ms`).toBe(rsMs);
    // 调用点真吃常数（⛔ 只比表：表对了而等待/超时臂折回字面量＝常数成死码——#137 那副脸）。
    expect(ts, '扩展壳超时臂没吃 ACK_TIMEOUT_MS（死码）').toContain('ACK_TIMEOUT_MS)');
    expect(read('src-tauri/src/mcpserver.rs'), '桌面 sim_push_tool 没吃 CANVAS_ACK_TIMEOUT_MS（死码）').toContain('CANVAS_ACK_TIMEOUT_MS');
  });

  // ①-g（R200／#128）：账上那颗 `configHash` 的两壳**字段名册**。它三批以来在桌面是写死的空串，
  // 而唯一查它的尺只问"键在不在场"（恒空照过＝名册 411/483 那族"恒绿断言"落在账本字段上的形状）。
  // 本闸问三件：① 桌面⛔ 再交空串；② 两壳折的是**同一组字段**（⛔ 同一算法：sha256 vs FNV-1a 是已声明分歧，
  // 拿两壳的串相等当判据会一直绿而一次也没证过事）；③ 两壳各自都还在"每调重算"（缓存/长度哨兵＝契约热更新时骗账本）。
  it('账本 configHash 的字段名册两壳同套、桌面⛔ 恒空（R200／#128）', () => {
    const tsAudit = read('extension/src/apiAudit.ts');
    const rsAudit = read('src-tauri/src/audit.rs');
    const rsGates = read('src-tauri/src/gates.rs');
    // 只取函数**体内**：两颗文件头都写着对方的名字（整档 contains＝注释也算，同一族第四次）。
    const body = (src: string, startRe: RegExp, label: string): string => {
      const i = src.search(startRe);
      expect(i, `${label} 找不到了（那一头换了写法，本闸的抽取要跟着改）`).toBeGreaterThanOrEqual(0);
      const rest = src.slice(i);
      const end = rest.indexOf('\n}');
      expect(end, `${label} 的函数体收不出来（缩进/结尾形状变了）`).toBeGreaterThan(0);
      return rest.slice(0, end);
    };
    const tsBody = body(tsAudit, /function configHash\(\)/, '扩展壳 configHash()');
    const rsBody = body(rsGates, /pub fn canon_contract/, '桌面 canon_contract()');
    for (const f of ['apiVersion', 'surfacesGlobal', 'surfaces', 'perm', 'sideEffects', 'requiresApproval']) {
      expect(tsBody, `扩展壳那颗 canon ⛔ 折 ${f}＝名册换了，本闸与桌面一头要跟着改`).toContain(f);
      expect(rsBody, `桌面那颗 canon ⛔ 折 ${f}＝两壳字段名册分家（同一份契约在两壳留下不同的"身份"）`).toContain(f);
    }
    expect(rsBody, '桌面 canon 里⛔ 有工具 id 排序＝同一份契约两种顺序两种摘要').toContain('.sort()');
    // ① 桌面⛔ 恒空：整行字面量钉（`"configHash": ""` 是这颗缺陷的原形状）。
    expect(rsAudit, '桌面又写死 `"configHash": ""`＝那颗数再次只在名册里在场').not.toContain('"configHash": ""');
    expect(rsAudit, '桌面 log() ⛔ 把摘要接进账行').toContain('"configHash": config_hash(root)');
    // ③ 两壳都⛔ 缓存：一条"每调重算"的定案被缓存实现悄悄换掉＝功能测试全绿而账本冻结（§协议⑧ 那颗 sha1 哨兵的同族）。
    expect(tsAudit, '扩展壳改成缓存 hash 了？那颗定案是"每调重算"').toContain('crypto.createHash');
    expect(rsAudit, '桌面 config_hash() ⛔ 现读契约（gates::effective）＝又回到冻结串').toContain('crate::gates::effective(root)');
  });

  // ①-h（R200／#117）：丢账那条链**每一环**都要在场——桌面三颗失败脸（建目录／开档／写行）以前只往 stderr 说话，
  // 而发版形态下 stderr ⛔ 读者。链上任何一环缺席，那颗数就变成"写了但没人读"（#148 那族在新出口上的形状）。
  // 环：计数(audit.rs) → 出口(status_json) → 桥类型(desktop.ts) → 上屏(statusDock.ts＋i18n) → 契约 returns → 扩展壳同名臂。
  it('审计现状四颗字段从计数到屏幕一条链不断（R200／#117，两壳同键名）', () => {
    const rsAudit = read('src-tauri/src/audit.rs');
    const tsAudit = read('extension/src/apiAudit.ts');
    const dock = read('src/lib/host/statusDock.ts');
    const shell = read('src/lib/host/desktop.ts');
    const en = read('src/i18n/en.ts');
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json')) as { tools: Record<string, { returns?: string }> };
    for (const k of ['ready', 'pending', 'lost', 'lastError']) {
      expect(tsAudit, `扩展壳 auditChannelState ⛔ 认得 ${k}＝正本换了本闸要跟着改`).toContain(k);
      expect(rsAudit, `桌面 channel_state ⛔ 交 ${k}＝两壳现状四颗分家`).toContain(`"${k}"`);
      expect(shell, `桥类型 ⛔ 带 ${k}＝前端读不到（#142 那族"数据住宿主里而画布没取"）`).toContain(k);
    }
    // 出口那颗：status_json 交的是整段现状（四颗键名住 audit.rs，⛔ 在这里逐颗重问一遍＝同尺两遍）。
    expect(proto, '桌面 status_json ⛔ 转出现状＝计数有而出口没').toContain('crate::audit::channel_state(root)');
    // 三颗失败脸都要记账（少一颗＝那一族丢账照旧静默）。按**支切**再各自问那颗 `note_lost`：
    // ⛔ 写成正文里隔 160 字符的邻近匹配（那要靠"下一支离得够远"才咬得住，改动一行距离就变成假绿——
    // 名册 411/412 那族"钉了个在场的名字"的尺，本批台架 M97–M99 三臂各摘一支来验它）。
    const slice = (src: string, from: string, to: string, label: string): string => {
      const a = src.indexOf(from);
      const b = src.indexOf(to, a + from.length);
      expect(a >= 0 && b > a, `${label} 切不出来（那一支的写法变了，本闸的锚点要跟着改）`).toBe(true);
      return src.slice(a, b);
    };
    for (const [label, from, to] of [
      ['建目录', 'if fs::create_dir_all(&dir).is_err()', 'let path = dir.join'],
      ['写行', 'Ok(mut f) =>', 'Err(e) => {'],
      // 开档支锚（2026-11-08 修）：旧锚从**全文第一颗** `Err(e) => {` 起切——C6 起 mac_key 的钥匙落盘臂
      // 排在 log_digest 前面＝切错了支。改从日档路径行起、测试支 `#[cfg(test)]` 止（生产开档臂全含）。
      ['开档', 'let path = dir.join', '#[cfg(test)]'],
    ] as const) {
      expect(slice(rsAudit, from, to, `桌面${label}那支`), `桌面${label}失败那支⛔ 记账＝那张脸照旧只往 stderr 说`).toContain('note_lost');
    }
    // 上屏那一环⛔ 可以⛔ 到（角标是这颗的唯一人类读者；只到 status＝又一颗"写了没人读"）。
    // ⚠ 钉的是**触发条件**整颗（`au && au.lost > 0`）而⛔ 是"体内出现过那颗字段"——
    // 把守卫改成 `if (false)` 时后者照旧在场，那是一颗只在名字上存在的尺（名册 411/412 那族）。
    expect(dock, '角标⛔ 吃审计现状＝丢账只在 status 里躺着').toMatch(/au && au\.lost > 0/);
    expect(dock, '角标那句中文没走 t()（#143 那族：硬中文⛔ 被 i18n 差闸管，切语言也不翻）').toContain("t('审计日志丢失 {n} 行'");
    expect(en, 'i18n 表里没那颗键＝英文界面拿到中文串').toContain("'审计日志丢失 {n} 行'");
    // 契约那颗 returns 也要带上这一段（agent 按契约读回包，⛔ 契约说六颗而实回七颗）。
    expect(contract.tools['host.status']?.returns ?? '', '契约 host.status 的 returns ⛔ 带 audit＝说明书比实现旧一轮').toContain('audit:{ready:boolean,pending:number,lost:number,lastError:string|null}');
    expect(dispatch, '扩展壳 status ⛔ 交那颗现状（两壳同名臂⛔ 同键集＝§4 老纪律）').toContain('audit: await auditChannelState(context)');
    // ⚠ 一颗**有意的不对称**各钉一头（⛔ 抹平，也⛔ 让它悄悄长大）：桌面一枪一行直写、⛔ 缓冲⇒`pending` 恒 0。
    expect(rsAudit, "桌面的 pending 不再是那颗恒 0＝要么真加了缓冲（那要改这颗尺），要么漏填").toMatch(/"pending": 0,/);
  });

  // ①-h2（R435／#204）：三态那条链的**上屏那一环**。折叠与回包两维由 apiOverlay／extensionHost／cargo 各自答，
  // 这一格只问"人看不看得见第三态"——少了它，`readError` 就成了又一颗"交上去了而屏幕上没人念"（#148 那族）。
  // ⚠ 钉的是**三元的第一支**而⛔ "正文里出现过 readError"：把它挪到 present 之后，读不动那颗会先被
  //   `present:true` 接走＝屏幕照说"那份档在场"，而字段名照旧在场（名册 411 那顆只在名字上存在的尺）。
  it('工程档第三态上屏一条链不断（R435／#204，角标＋设置面板＋i18n＋契约）', () => {
    const dock = read('src/lib/host/statusDock.ts');
    const panel = read('src/canvas/SettingsPanel.tsx');
    const shell = read('src/lib/host/desktop.ts');
    const en = read('src/i18n/en.ts');
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json')) as { tools: Record<string, { returns?: string }> };
    // 角标：第三态那颗臂排在 present 之前，且⛔ 落进"没改动生效字段"那句。
    expect(dock, '角标⛔ 吃 readError＝读不动那颗只在回包里躺着').toMatch(/if \(ov\?\.readError\)/);
    expect(dock.indexOf('ov?.readError'), '第三态臂排在 present 之后＝读不动被"那份档在场"先接走').toBeLessThan(dock.indexOf('else if (ov?.present)'));
    expect(dock, '角标那句⛔ 走 t()').toContain("t('工程配置文件读不出（按默认运行）')");
    // 设置面板两段各一条三元＋一行红色事实串（事实串要原样上屏，⛔ 只说"读不成"而不说是哪颗档）。
    for (const [seg, key, sentence] of [
      ['override', '工程配置文件读不出（按默认运行）', '工具范围读取失败：本次按默认范围运行（工程里的设置未生效）'],
      ['grants', '授权档案读不出（按默认策略运行）', '授权设置读取失败：本次按默认策略运行（工程里的授权未生效）'],
    ] as const) {
      expect(panel, `设置面板 ${seg} 段⛔ 认第三态`).toContain(`st.${seg}.readError ? t('${key}')`);
      expect(panel, `设置面板 ${seg} 段⛔ 把事实串念出来＝用户说不出是哪颗档读不动`).toContain(`String(st.${seg}.readError)`);
      expect(panel, `设置面板 ${seg} 段那句下落⛔ 走 t()`).toContain(`t('${sentence}')`);
      expect(en, `i18n 缺「${key}」＝英文界面拿到中文串`).toContain(`'${key}'`);
      expect(en, `i18n 缺「${sentence}」`).toContain(`'${sentence}'`);
    }
    // 桥类型两处都要有那颗键（少一处＝那一段在类型层就读不到）。
    expect(shell.match(/readError: string \| null/g)?.length ?? 0, '桥类型两处（收窄／档案）各要一颗 readError').toBe(2);
    // 契约两颗 returns 同批（agent 按契约读回包）。
    expect(contract.tools['host.status']?.returns ?? '', '契约 host.status 的 returns ⛔ 带 readError').toContain('readError:string|null');
    expect(contract.tools['sys.selfCheck']?.returns ?? '', '契约 sys.selfCheck 的 returns ⛔ 带 readError').toContain('readError:string|null');
  });
  // ①-i（R200／#150＋#151）：**agent 读到的目录**这一族的两条口径。
  // #151＝目录那颗 `surfaces` 必须来自生效契约（旧版硬写 `["mcp"]`＝工程关掉 mcp 面后目录照报可用，
  //        调用才被闸②拒；扩展壳一直交的是契约原值⇒同一颗工具名两壳回答不同的话）。
  // #150＝面向 agent 的字符串⛔ 抄第二遍颗数／写面下落（`mcp/mcp-server.cjs:85` 把卡片 description
  //        原样拼进 MCP `tools/list`，`sys.listTools` 的 message/hint 也直接送到 agent 的决策里）。
  it('目录里的 surfaces 两壳都取自生效契约、颗数只由回包现报（R200／#150＋#151）', () => {
    const rs = read('src-tauri/src/mcpserver.rs');
    const domain = read('extension/src/toolsDomain.ts');
    const shim = read('mcp/mcp-server.cjs');
    // 成对判：两壳发布的那颗 surfaces 都来自契约（扩展壳 `ct?.surfaces`／桌面从 effective contract 取）。
    expect(domain, '扩展壳 listTools ⛔ 交契约的 surfaces＝正本换了本闸要跟着改').toContain('surfaces: ct?.surfaces');
    expect(rs, '桌面 listTools ⛔ 从生效契约取 surfaces').toContain('c.get("surfaces")');
    expect(rs, '桌面又回到硬写 `["mcp"]`＝#151 那颗缺陷本体回来了').not.toContain('"surfaces": ["mcp"]');
    // 桌面目录的输入＝折过工程档的那颗源（与闸同一份，⛔ 另起一本账）。
    expect(rs, 'tools_list_json ⛔ 收生效契约当输入').toMatch(/fn tools_list_json\(contract: &Value\)/);
    expect(rs, '调用点⛔ 把生效契约喂进去（表对了而调用点喂默认账＝还是两份源）').toContain('tools_list_json(&contract)');
    // #150：那颗卡片描述与 NOT_REGISTERED 的两句话⛔ 再有颗数／统一化的写面陈述；正件＝指向现报那颗。
    // ⚠ 尾锚：R226／#123 摘掉了登记表那颗 `required: &[]`（必填归名册）⇒ 尾锚改按下一颗字段 `returns:`。
    // 搬走一段代码＝同批搬走指着它的所有针（名册 734／856）：这条不跟着改，切片会一路跑到文件尾、
    // 把邻居卡片的正文吞进来，读到的是"别颗的 0 颗"＝假红（本批第一跑正是这颗在响）。
    const card = (rs.split('id: "sys.listTools"')[1] ?? '').split('returns:')[0];
    expect(card.length, 'sys.listTools 那张卡片切不出来＝本闸瞎了').toBeGreaterThan(40);
    expect(card, '目录卡片的 description 又把颗数抄了一遍').not.toMatch(/0 颗|只读三颗/);
    expect(card, 'description 得指回那颗现读的 `total`（正件：禁项⛔ 是把话做哑）').toContain('total');
    // ⚠ 切的那一段必须**有尾锚**：`hint` 那支往后到 `}).to_string()` 为止——整档扫会吃到本档测试自己写的
    // 那句禁项字面量（名册 483/790 那族：尺的正文被尺自己数进去）。
    const nregHint = (rs.split('API_NOT_REGISTERED]')[1] ?? '').split('}).to_string()')[0];
    expect(nregHint, 'NOT_REGISTERED 那两句切不出来＝那一支改了写法').toContain('hint');
    expect(nregHint, 'hint 又把"写面真过浮卡"说成统一事实（8 颗里只 2 颗 requiresApproval）').not.toContain('真过浮卡');
    expect(nregHint, 'hint 要说清放行归哪颗档（正件）').toContain('requiresApproval');
    // 传播链在场的一句实据：那颗 description 是**逐字**送进 MCP tools/list 的（这条边不在，#150 就只是注释难看）。
    expect(shim, 'shim 不再原样转述 description＝这条"发给 agent"的边变了，#150 的射程要跟着重数').toContain('description: `${t.description');
  });

  // ①-j（R200／#115）：屏幕上那句"谁在答"。缺陷不是崩而是**说假话**：面板抬头恒定"AI 助手"、每行前缀逐字 `AI:`，
  // 而 `AgentHost.configure` 在 `src/**` 零调用点＝两壳只能跑 mock 罐头。这一族要三件事同时在场：
  // 名册一份（shared JSON）·桌面读数同键（backend/model/apiKeyPresent/permissionMode/rows）·面板吃读数而⛔ 吃字面量。
  // R344（用户硬尺②）：扩展壳读数臂摘除——status 的 `agent` 段成**桌面独有**（登记分岔：dispatch 侧反转钉）。
  it('agent 后端读数：名册一份主人、桌面同键、面板那句念的是真值（R200／#115；R344 扩展壳臂摘除）', () => {
    const rsAgent = read('src-tauri/src/agent.rs');
    const panel = read('src/canvas/ChatPanel.tsx');
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json')) as { tools: Record<string, { returns?: string }> };
    // ① 名册唯一真源：桌面读那份 JSON（⛔ 再列一份后端名——#139 那张可执行表已经吃过一次"两壳两张表"）
    expect(rsAgent, '桌面不再读 shared 那份名册＝后端清单又要各自漂').toContain('include_str!("../../shared/agentBackends.json")');
    // ② 桌面 status 交 `agent`，且四颗键同名；R344：扩展壳⛔ 再交（键级分岔登记在 rpcReplyFaces 的 diverge）
    expect(proto, '桌面 status_json ⛔ 转 agent 段').toContain('"agent": crate::agent::readout(root)');
    expect(dispatch, '扩展壳 status 又交 agent 段＝R344 登记的分岔过期（该销账或该回滚，⛔ 静默两头对不上）').not.toContain('agent: agentReadout()');
    for (const k of ['backend', 'model', 'apiKeyPresent', 'permissionMode', 'rows']) {
      expect(rsAgentProd, `桌面 readout ⛔ 交 ${k}＝读数分家`).toContain(`"${k}"`);
    }
    expect(contract.tools['host.status']?.returns ?? '', '契约 host.status 的 returns ⛔ 带 agent 段＝说明书比实现旧一轮')
      .toContain('agent:{backend:string,model:string|null,apiKeyPresent:boolean,rows:');
    // ③ 面板念真值：那颗禁项＝字面量 "AI:"（原缺陷的脸），正件＝用 `speaker` 且切换真的走 configure
    expect(panel, '面板又回到逐字写 "AI:"＝屏幕上那句话⛔ 有真值').not.toContain("'AI:'");
    expect(panel, '抬头/行前缀没吃那颗读数＝这颗入口白装（写了没人读，#148 那族）').toContain('{speaker}');
    expect(panel, '面板的"换后端"没真走宿主 configure＝一颗假按钮').toContain('configure(');
    expect(panel, '面板没读 status.agent＝名册与可用性上不了屏').toContain('bridgeStatus()');
    expect(read('src/canvas/CanvasApp.tsx'), '那颗入口按钮的提示语还写着"AI 助手"（同一句假话的入口位）').not.toContain("t('AI 助手')");
    // ⑤ 那入口的**活闸锚点**成对钉死（R200 束11 的教训）：束10 把 `title` 改名，而 `r164` 的 boot marker 还按
    // `button[title="AI 助手"]` 认元素 ⇒ 整条臂炸在 30 s 超时上、后面八格⛔ 跑到，而 vitest 45/45・cargo 72/0 全绿
    // ＝⛔ 一把尺知道那颗选择器存在。成对钉＝产品那颗锚与仪器那串选择器少任何一颗都要红。
    // R344：入口按钮改为 `isDesktopShell()` 门控（扩展壳⛔ 再渲染＝硬尺②），r164 走的又是纯 HTTP 画布（无
    // `__TAURI__`）⇒ boot marker 迁去常驻的 settings-entry（同款 data-testid 钉法）；产品侧两颗 testid 都在。
    const gate164 = read('tests/r164-desktop-compile-gate.cjs');
    expect(read('src/canvas/CanvasApp.tsx'), '入口那颗⛔ 带 data-testid＝活闸只能按上屏文案认元素（#153 那一族）').toContain('data-testid="agent-entry"');
    expect(gate164, 'r164 的 boot marker 不再钉那颗 data-testid＝它又去吃上屏文案了（改名就炸整档）').toContain(`marker: 'button[data-testid="settings-entry"]'`);
    // ④ 密钥⛔ 外流：读数只交"填了没有"
    // 射程＝readout 函数体（2026-11-23 报障②随迁：set_config 的输入面与 merge 测试 json 合法带
    // "apiKey" 键名——整文件正则会把正当输入误当泄漏；泄漏的定义在**回包面**）。
    const readoutBody = rsAgent.slice(rsAgent.indexOf('fn readout_of'), rsAgent.indexOf('/// mock 脚本路径'));
    expect(readoutBody.length > 100, 'readout_of 函数体切出来要真实存在（锚掉了这把尺就空跑）').toBe(true);
    expect(readoutBody, '桌面把 apiKey 原值交进了 status（⛔ 上屏⛔ 进账同一条底线）').not.toMatch(/"apiKey":\s/);
    expect(readoutBody, 'key 只许报在场布尔，URL 可回显（非秘密）').toMatch(/apiKeyPresent/);
    expect(readoutBody, '权限档只回档名（⛔ 回整颗 config／args）').toContain('"permissionMode": permission_mode');
  });

  it('permissionMode 契约：agentConfig 原样透传字符串/null/缺席，前端状态与 Rust status 同键', async () => {
    const configShape = /export interface AgentConfig \{([\s\S]*?)\n\}/.exec(agentHost)?.[1] ?? '';
    expect(configShape, 'AgentConfig 形状抽不到＝这把尺瞎了').toContain('permissionMode?: string | null;');
    const desktop = read('src/lib/host/desktop.ts');
    const readoutShape = /export interface AgentReadout \{([\s\S]*?)\n\}/.exec(desktop)?.[1] ?? '';
    expect(readoutShape, 'AgentReadout 形状抽不到＝这把尺瞎了').toContain('permissionMode?: string | null;');
    expect(rsAgentProd, 'Rust merge 必须认 permissionMode（缺席继承／null 清）').toContain('inherit("permissionMode", |c| c.permission_mode.clone())');
    expect(rsAgentProd, 'status.agent 必须走 effective 的真配置').toContain('readout_of(Some(&effective(root)))');

    const globals = globalThis as { window?: unknown };
    const hadWindow = Object.prototype.hasOwnProperty.call(globals, 'window');
    const previousWindow = globals.window;
    globals.window = { acquireVsCodeApi: () => ({}) };
    try {
      const { getAgentHost } = await import('../../src/lib/host/agentHost');
      const { rpc } = await import('../../src/lib/host/vscodeHost');
      const rpcMock = vi.mocked(rpc);
      rpcMock.mockReset();
      rpcMock.mockResolvedValue(undefined);
      const host = await getAgentHost();
      await host.configure('claude', { permissionMode: 'plan' });
      expect(rpcMock, '权限档字符串必须原样进 agentConfig.config').toHaveBeenLastCalledWith('agentConfig', {
        backend: 'claude', config: { permissionMode: 'plan' },
      });
      await host.configure('opencode', { permissionMode: null });
      expect(rpcMock, '切后端时显式 null 必须透传，不能被前端省略').toHaveBeenLastCalledWith('agentConfig', {
        backend: 'opencode', config: { permissionMode: null },
      });
      await host.configure('aider', {});
      expect(rpcMock, '缺席必须保持缺席，交给 Rust merge 继承').toHaveBeenLastCalledWith('agentConfig', {
        backend: 'aider', config: {},
      });
    } finally {
      if (hadWindow) globals.window = previousWindow;
      else delete globals.window;
    }
  });

  it('agent acceptEdits 不冒充桥自动写入：覆写仍审批、原生写面仍禁用', () => {
    const fullAccessStart = rsAgentProd.indexOf('pub(crate) fn explicit_full_access');
    const fullAccessEnd = rsAgentProd.indexOf('/// F1（P2-1', fullAccessStart);
    expect(fullAccessStart >= 0 && fullAccessEnd > fullAccessStart, 'explicit_full_access 函数体切不出来＝本闸瞎了').toBe(true);
    const fullAccess = rsAgentProd.slice(fullAccessStart, fullAccessEnd);
    expect(fullAccess, '桥豁免仍只认精确 bypassPermissions').toContain('Some("bypassPermissions")');
    expect(fullAccess, 'acceptEdits 不得借用含覆写的完全访问窄名单').not.toContain('acceptEdits');
    expect(rsAgentProd, '有闸姿态必须继续摘原生 Edit/Write/NotebookEdit/Bash').toContain('a.extend(disallowed_tools_args(posture.gated));');
    expect(rsAgentProd, 'acceptEdits 必须有独立的诚实桌面语义文案').toContain('acceptEdits 不等于桌面桥自动写入');
    expect(rsAgentProd, '文案必须明确桥编辑与覆写继续审批').toContain('继续走既有审批');
    expect(rsAgentProd, '文案不得把 acceptEdits 说成 bypassPermissions').toContain('不等于 bypassPermissions');
  });

  it('agent Claude MCP 失败 spawn 前上屏并收口，VV_DISABLE_MCP 仅保留诚实裸跑', () => {
    expect(rsAgentProd, '桥装配必须交可判定的三态结果，不能再把故障折成空参').toMatch(
      /fn claude_mcp_args_with\([\s\S]*?-> Result<Option<\(Vec<String>, PathBuf\)>, String>/,
    );
    expect(rsAgentProd, '显式禁用必须短路成 Ok(None)，不得探桥或写盘').toMatch(/if disabled \{\s*return Ok\(None\);\s*\}/);
    expect(rsAgentProd, '禁用裸跑文案必须点名显式对比模式与未挂载').toContain('VV_DISABLE_MCP 已显式设置');
    expect(rsAgentProd, '禁用裸跑文案不得再说桥已就位').toContain('桌面桥未挂载');

    const runStart = rsAgentProd.indexOf('pub fn run(');
    const runEnd = rsAgentProd.indexOf('/// 连接探针', runStart);
    expect(runStart >= 0 && runEnd > runStart, 'agent::run 函数体切不出来＝本闸瞎了').toBe(true);
    const run = rsAgentProd.slice(runStart, runEnd);
    const call = run.indexOf('claude_mcp_args(&app, &cwd)');
    const failure = run.indexOf('Err(reason) => {');
    const emit = run.indexOf('claude_mcp_failure_event(&session_id, &reason)');
    const spawn = run.indexOf('command.spawn()');
    expect(call >= 0 && failure > call && emit > failure && spawn > emit, '桥故障必须在 spawn 前进入失败臂并上屏').toBe(true);
    const arm = run.slice(emit, spawn);
    expect(arm, '失败臂必须 return，禁止继续无桥裸跑').toContain('return;');
    expect(run, '旧形空参解构＝故障静默裸跑，必须退役').not.toContain('let (mcp_args, mcp_cfg) = claude_mcp_args(&app, &cwd);');
  });

  // ①-k（R200／#115 后半）：那颗 `verilogViz.agent.backend` 是不是**真有消费者**——#121／#136 那一族的形状是
  // "在册、可写、两份文档都说了它，而运行期零消费点"。R344（用户硬尺②）后这颗尺的答案改成**登记在案的单侧**：
  // 消费者＝桌面壳（同一份工程设置里的那颗键，agent.rs 真起后端时读它）；扩展壳零消费＝**有意的**（硬尺②
  // 摘除自带 AI 面，⛔ 是 #121 那种"忘了接线"）——所以这颗尺两头都钉：桌面的消费链在场・扩展壳的零消费
  // 别又悄悄长回来（长回来要么销掉这颗登记、要么红着出来）。
  it('agent.backend：名单三处同文，桌面壳真读它；扩展壳零消费＝R344 登记（R200／#115 后半）', () => {
    const roster = (JSON.parse(read('shared/agentBackends.json')) as { backends: { id: string }[] }).backends.map((b) => b.id).sort();
    const spec = VV_SPECS.find((s) => s.key === 'agent.backend');
    expect(spec, '折叠表里那颗 agent.backend 不见了＝设置与 status 从此分家').toBeTruthy();
    expect([...(spec?.enumOf ?? [])].sort(), '折叠表的名单与名册分岔（一边加了后端另一边没加）').toEqual(roster);
    const pkg = JSON.parse(read('extension/package.json')) as any;
    const declared = pkg.contributes.configuration.properties['verilogViz.agent.backend'];
    expect(declared, '说明书里没有那颗键＝折叠表点了个用户改不到的东西').toBeTruthy();
    expect([...declared.enum].sort(), '设置说明书的 enum 与名册分岔').toEqual(roster);
    expect(declared.default, '默认值与名册里那颗 mock 不同＝首启说的是两套话').toBe('mock');
    // 桌面：Rust 那张表与四域名单都认这颗；且它读的是那颗**已在场**的折叠出口（⛔ 为这一个键另写一份 JSON 读法＝#116 老家）
    const rsProto = read('src-tauri/src/protocol.rs');
    expect(rsProto, 'Rust 折叠表里没有 agent.backend＝两壳各折各的').toContain('key: "agent.backend"');
    expect(rsProto, 'Rust 的域名单⛔ 带 agent＝拼错的 agent.xxx 不再点名（桌面与扩展两种真值）').toContain('["compile", "sandbox", "bindings", "agent"]');
    expect(rsProto, 'get_config 又变回私有＝agent 那头只能另写一份读法').toContain('pub(crate) fn get_config');
    // R200／#154：缺陷本体住在**调用方**（旧版先 `v.get("verilogViz")` 剥一层 ⇒ 平名与真嵌套两族整族读不到）。
    // 只在主人里放宽⛔ 够——两壳的调用点也得交同一层，所以这一条钉的是"⛔ 再各自剥"。
    expect(rsProto, 'get_config 又先剥一层 `verilogViz`＝真 VS Code 写的平名与人手写的真嵌套在桌面读不到，而扩展壳照生效').not.toContain('v.get("verilogViz").cloned()');
    expect(rsProto, '桌面⛔ 把整份 JSON 交给折叠主人＝形状取舍又回到调用方各写一套').toContain('fold_vv_settings(&vv)');
    expect(read('shared/hostConfig.ts'), '主人只查两种形状＝#154 那一族回来（子对象点分／真嵌套其中一种没认）').toContain('sub[s.key]');
    const rsAgent = read('src-tauri/src/agent.rs');
    expect(rsAgent, '桌面⛔ 复用那颗折叠出口＝两处各读一份 settings.json（#147 那套容忍式读法只许有一份）').toContain('crate::protocol::get_config(root)');
    expect(rsAgent, '桌面上那颗"工程档点名的后端"没了＝面板与进程都只认 mock').toContain('fn effective_with');
    // 成对钉最要紧的一环：**面板念的那颗**与**真起进程的那颗**问的是同一个出口（⛔ 一处问 CURRENT、一处问档）
    expect(rsAgent, 'status 那句⛔ 走 effective＝屏幕上说一套、spawn 干一套').toContain('readout_of(Some(&effective(root)))');
    expect(rsAgent, 'run() ⛔ 走那颗折好的出口＝那颗键写在设置里而起的还是 mock').toContain('let cfg = effective_with(picked.clone(), &cwd);');
    // R309（安全）同批加的一根针：放开姿态＋本窗口⛔ 亲手选过＝不起进程。判据函数存在而⛔ 被 run() 调＝
    // 那颗闸是画的（R296 那一族「声明得出／⛔ 生产者」），所以钉**调用点**而⛔ 只钉定义。
    expect(rsAgent, '桌面那颗「放开姿态要先在场点头」⛔ 接在 run() 上＝判据白写').toContain('if ungated_without_consent(&window_picked, &cfg) {');
    // R310／#199：账上那一行「这一轮给了多大面」桌面侧同形状。钉的是**四颗键的字面**＋**调用点**
    // （只钉函数定义＝那行可以白定义着没人落账，R296 那一族「声明得出／⛔ 生产者」在这里的第二副脸）。
    expect(rsAgent, '桌面的姿态串缺键＝两壳账本并读时对不上（四颗在前）').toMatch(
      /format!\(\s*"backend=\{\} mode=\{\} gated=\{\} nativeTools=\{\}",\s*backend_id, p\.mode, p\.gated, native_tools\s*\)/);
    expect(rsAgent, '桌面⛔ 把那一行落进账（或落点被搬走）＝「有闸有账」这句话在主发货形态又成假的')
      .toMatch(/crate::audit::log_ref\(\s*&cwd,\s*"agentRun",\s*"agent\.posture",\s*"auto",\s*0,/);
    // R344 扩展翼：零消费＝登记终态。三颗反转钉（谁把扩展侧消费长回来＝当场红，要么先改这颗登记）：
    // ① dispatch ⛔ 再有 agentRun 姿态行；② extension.ts ⛔ 再有「设置→运行期」那颗应用函数；
    // ③ package.json ⛔ 再有那颗「挑后端」命令（命令在册而⛔ 注册＝#121 那族的第二副脸）。
    const extMain = read('extension/src/extension.ts');
    expect(read('extension/src/dispatch.ts'), '扩展壳又把 agentRun 姿态行落进账＝R344 登记过期').not.toContain('agent.posture');
    expect(extMain, '扩展壳又接上「设置→运行期」那步（applyBackendFromSettings）＝R344 登记过期').not.toContain('applyBackendFromSettings');
    expect(extMain, '那颗"挑后端"命令又回来了（硬尺②：扩展壳⛔ 自带 AI 面）').not.toContain(`registerCommand('verilogViz.agent.pickBackend'`);
    expect(JSON.stringify(pkg.contributes.commands), '命令又在册而⛔ 注册＝两颗不同文的入口名单（R344 该摘净）').not.toContain('verilogViz.agent.pickBackend');
  });

  // ①-l（R200／#120 前半）：那张"看得见设置"的脸。这里钉的是三件**各自都会悄悄坏**的事：
  //  a) 面板列的键集⊏ 折叠表的键集——新增一颗设置而屏幕上永远看不见那颗＝#120 的本体换个位置回来；
  //  b) 入口只挂在一块画布上——桌面有两块画布页（`index.html` 编译／`doc.html` 文档），另一页⛔ 脸＝够不着；
  //  c) 活闸的选择器与产品那颗 `data-testid` 分家——束11／#153 那次改文案炸掉整档 30 s 超时，形状一样。
  it('设置面板：键集与折叠表同册、两块画布都挂、活闸钉的是同一颗 testid（R200／#120 前半）', () => {
    const panel = read('src/canvas/SettingsPanel.tsx');
    const dock = read('src/canvas/SettingsDock.tsx');
    // R236／#171 改口：那一屏的行从此**由写面名册派生**（旧形状是手列 15 行 `['键', cfg.…]`，上面那颗正则量的就是那一列）。
    // 换问法之后照样咬得住同一件事，而且咬得更准：① 面板必须逐颗走名册（手列回来＝名册加一颗而那颗永远没脸——
    // `verilogViz.language` 就是这么隐身的）；② 名册必须⊇ 折叠表（上得了屏却改不动＝两册分家）。
    expect(panel, '那一屏又回到手列键名＝这把尺瞎了，也＝那颗新键永远没脸').toContain('SPEC_ROWS.map');
    expect(panel, '名册出口换了名＝上面那颗 needle 变聋').toContain('const SPEC_ROWS: readonly VVWritableSpec[] = VV_WRITEABLE');
    const writable = new Set(VV_WRITEABLE.map((s) => s.key));
    expect(writable.size, '写面名册读到空＝下面每颗 has 断言全体恒真').toBeGreaterThanOrEqual(VV_SPECS.length);
    for (const s of VV_SPECS) {
      expect(writable.has(s.key), `${s.key} 上得了屏却⛔ 改不动＝折叠表与写面名册分家`).toBe(true);
    }
    expect(panel, '面板⛔ 问出处那颗出口＝界面自己拼一份默认值冒充用户的配置（#116 的假权威）').toContain('bridgeConfigProvenance()');
    expect(panel, '面板⛔ 问姿态＝后端／审计／收窄三段没得念（#141「有话而上不了屏」的配置版）').toContain('bridgeStatus()');
    expect(panel, '没认的键⛔ 再说为什么没认＝只点名不解释（#172 那一族：帽咬了而那句不上屏）').toContain('WHY[i.why]');
    expect(dock, '入口⛔ 带 data-testid＝活闸只能按上屏文案找人（束11 那次整档静默不跑）').toContain('data-testid="settings-entry"');
    const pages: Array<[string, string]> = [['编译画布', read('src/canvas/CanvasApp.tsx')], ['文档画布', read('src/doc/DocApp.tsx')]];
    for (const [who, src] of pages) {
      const hits = src.split('<SettingsDock').length - 1;
      expect(hits, `${who}上那颗设置入口挂了 ${hits} 处（0＝那一页⛔ 脸；2＝同一页两颗⚙）`).toBe(1);
    }
    for (const [who, src] of pages) {
      expect(src, `${who}自己内联了一份面板＝第二份实现（本项目登记最多那一族）`).not.toContain('<SettingsPanel');
    }
    const gate = read('tests/r195-status-dock-gate.cjs');
    expect(gate, '活闸⛔ 点这颗入口＝[11][12][13] 三档下落全没跑而退出码照旧 0（钉的是那句 click 的字面串，⛔"文件里 somewhere 有这颗串"——漂一处抓不到）').toContain(`p.click('button[data-testid="settings-entry"]')`);
  });

  // ①-m（R200／#146）：闸前预演那颗判据**只许有一份**。缺陷形状不是"桌面没这颗"（那由 `desctool` 那格 cargo
  // 行为测试管），而是"两壳各手写一遍 blockers 的句子与判断"——同一颗工具被问两次交出两种"为什么被拦"，
  // 而预演正是 agent 下枪前唯一的证据。⇒ 三处一起钉：主人在场・扩展壳**只**交本壳事实・桌面镜像吃**同一张**夹具。
  it('闸前预演：判据住一份主人，两壳各自只交「本壳事实」，桌面那颗 describeTool 真挂在桥的注册表上（R200／#146 D1）', () => {
    const owner = read('shared/apiProbe.ts');
    const tsdom = read('extension/src/toolsDomain.ts');
    const rsGates = read('src-tauri/src/gates.rs');
    const bridge = read('src-tauri/src/mcpserver.rs');
    expect(owner, '主人里总闸那半颗⛔ 与 fold 同源（两壳判据分岔的起点就在这颗谓词）').toContain('surfacesGlobal?.[surface]');
    expect(tsdom, '扩展壳回到自己手写判据＝两壳两种"为什么被拦"（#146 的根回来）').toContain('gateProbe(c.surfacesGlobal, {');
    expect(tsdom, '扩展壳⛔ 再自己拼那五句句子（主人一份才配叫"预演"）').not.toContain('契约总闸 surfacesGlobal 关着');
    expect(rsGates, '桌面⛔ 有镜像判据（预演⛔ 是主形态上 agent 能问的东西）').toContain('pub fn probe(');
    // R331：夹具名在正文注释里也出现＝替 include_str 本体答到——改钉「吃档形」那一行。
    expect(rsGates, '桌面镜像吃同一张成对夹具——两壳各跑各的案＝对账⛔ 成立').toContain('include_str!("../../shared/apiProbeFixtures.json")');
    expect(rsGates, '桌面镜像的句子漂一个词，夹具那一案要当场抓（⛔ 靠注释说"我们同文"）').toContain('端点未开放：闸②按 surface=');
    expect(bridge, '桌面桥的注册表没挂这颗＝agent 还是只能真打一枪才知道被哪道闸拦').toContain('id: "sys.describeTool"');
    expect(bridge, '分发臂缺那颗＝注册表与 match 分家（目录说有、打来⛔ 认得）').toContain('"sys.describeTool" => describe_tool(root, &args)');
    expect(bridge, '桥那颗深档⛔ 自己算闸，只交本壳事实（判断住 gates::probe）').toContain('crate::gates::probe(');
    // 预演的**线名词表**两颗都要在场、同四颗：#140 把 `doc` 加进端点表，而 `doc` ⛔ 是工具线（⑤-补39 口径①），
    // 所以"按哪条线判"吃的是一张**比端点表少一颗**的表——两壳这张表漂一颗＝对同一个 surface 实参交两种答案。
    expect(tsdom, '扩展壳的工具线词表漂了（四颗是它的形状）').toContain("const SURFACES: readonly string[] = ['ui', 'rpc', 'mcp', 'cli'];");
    expect(rsGates, '桌面缺同一张工具线词表＝预演只能硬写自己那条线（吞实参就回来了）').toContain('pub const TOOL_SURFACE_NAMES: [&str; 4] = ["ui", "rpc", "mcp", "cli"];');
    expect(bridge, '桌面预演⛔ 吃 surface 实参＝吞实参还回一份看着对的答案（#105／R178 那一族）').toContain('crate::gates::TOOL_SURFACE_NAMES.contains');
    expect(bridge, '回包那句 asked 必须是**算出来的**四颗，⛔ 是四颗字面量').toContain('"asked": { "surface": surface, "subject": subject, "askedSurface": asked_surface, "surfaceFallback": surface_fallback }');
    // 说明书⛔ 抄第二遍颗数：那颗数由注册表现读（R198 那颗纪律；R200/#150 抓的就是"话里手抄的颗数"）
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json')) as any;
    expect(bridge, '桌面那颗的 returns 与契约不同文＝第四份说明书（#124 那一族）').toContain(contract.tools['sys.describeTool'].returns);
  });

  // ①-n（R200／#157）：#142 的第二半＝"记住上次工程＋屏幕上说得出是哪颗目录"。
  // 这一颗的判据**不在两壳同形**那一维（两壳各报自己的真值），在**这句话有没有主人**：
  // 路径与下落由宿主算（`status` 回包两键），界面只念；启动根的判断收成 `resolve_startup_root` 一颗纯函数。
  it('工程目录那两键＝宿主算·界面念，且启动根那颗纯函数真的被 setup 用上了（R200／#157）', () => {
    const boot = read('src-tauri/src/main.rs');
  const proto = read('src-tauri/src/protocol.rs');
    const tsdisp = read('extension/src/dispatch.ts');
    const home = read('src/app/Home.tsx');
    const api = JSON.parse(read('extension/api/vv-api.defaults.json')) as any;
    expect(boot, '启动根没收成一颗纯函数＝三档下落散在 setup 里，cargo 侧⛔ 驱动不到').toContain('pub fn resolve_startup_root(');
    expect(boot, 'setup ⛔ 用那颗纯函数（写了函数没用＝假守卫）').toContain('let (root, source) = resolve_startup_root(');
    // 那颗纯函数里最要紧的一条规矩**钉整行**：显式给的 cwd 永远优先（⛔ 让"上次工程"顶掉换窗/`pnpm app` 那颗）。
    // 语义级证据在 cargo `double_click_reopens_the_last_picked_project`（③ 那一发）；这颗字面锚是给台架 M142 的针落点。
    expect(boot, '「显式 cwd 优先」那行漂了＝换窗口会串根（cargo 那格也会红，两颗各管一头）').toContain('if cwd != exe_dir {');
    expect(boot, '挑过的目录没落盘＝下次双击还是回到 exe 那颗目录（#157 的本体）').toContain('save_last_project(&dir, &opened)');
    expect(boot, '记住失败⛔ 悄悄吞（发版形态下 stderr 没读者）').toContain('但下次启动不会记得这颗目录');
    expect(boot, '未选择工程时停在欢迎页（⛔ 开机自动摆选框＝迎面劫持）').toContain('未选择工程时停在欢迎页');
    expect(boot, '自动摆框那支已退役').not.toContain('if source == RootSource::NoProjectChosen && !blank {');
    // R666b（D5）：桌面那颗键改条件臂——`noProjectChosen` 档报 null（⛔ 装目录冒充工作区），其余档报真根；
    // 键名在场纪律不变（这句仍不许只活在窗口标题里）。
    expect(proto, '姿态回包缺那颗目录＝这句话至今只活在窗口标题里（#172 那一族）').toContain('"projectRoot": if matches!');
    expect(proto, '非空档照报真根（D5 只收 null 档）').toContain('json!(root.to_string_lossy())');
    // R331：全档文本里 cargo 测试那一处替生产键答到——剥掉自检区，生产键被摘当场红。
    expect(protoProd, '下落（启动带的／上次挑的／还没选）要说得出，⛔ 让界面猜').toContain('"projectRootSource"');
    expect(tsdisp, '扩展壳同名臂⛔ 带这两键＝两壳键集分家（§4 老纪律）').toContain('projectRoot: projectRoot(context).fsPath, projectRootSource: ');
    // R331：头注释提过这颗 testid＝替真 JSX 属性答到——改钉 JSX 那一整形。
    expect(home, '首页⛔ 念这句话＝屏幕上仍⛔ 一处说得出是哪颗目录').toContain('<p className="d" data-home-root>');
    expect(home, '首页那颗读的是 `status`（⛔ 再开一颗 RPC 面）').toContain('bridgeStatus().then((s: ShellStatus) => { if (live) { setRootLine(rootLineFor(s)); setRootPath(s.projectRoot || null); setRootSource(s.projectRootSource ?? \'\'); } })');
    expect(api.tools['host.status'].returns, '契约的 returns ⛔ 补这两颗＝第四份说明书（#124 那一族）').toContain('projectRoot:string, projectRootSource:string');
  });

  // ①-d（R163-A）：Rpc/Doc 支路的闸账接线在场（trace/log/check_required 缺席＝桌面无闸无账，静默失灵）。
  it('R163-A 桌面 Rpc/Doc 接线在场（无闸无账＝静默失灵）', () => {
    expect(proto, 'Rust ⛔ check_required 闸').toContain('fn check_required');
    expect(proto, 'Rpc 支路必须调用同一执行体').toContain('rpc_reply(&root, &parsed, &|op| push_desktop_op(&app, &state, op), &fx)');
    const rpcBody = proto.slice(proto.indexOf('fn rpc_reply('), proto.indexOf('fn dispatch('));
    expect(rpcBody, 'Rpc 执行体没接账').toMatch(/log\(\s*root,\s*&method,\s*verdict,\s*t0\.elapsed\(\)\.as_micros\(\),[\s\S]{0,260}"desktop",\s*"ui",\s*\);/);
    expect(rpcBody, '信封没带 trace（人手里那串对不上账）').toContain('m.insert("trace".into()');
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
    const MCP_WRITE = ['bindings.complete', 'bindings.materialize', 'bindings.set', 'circuits.editGraph', 'circuits.patchCell', 'circuits.toggle', 'circuits.undoEdit',
      'compile.compileAndShow', 'compile.completeBindings',
      'fs.appendTextFile', 'fs.createFile', 'fs.createFolder',
      'fs.delete', 'fs.duplicateFile', 'fs.duplicateFolder', 'fs.import', 'fs.move', 'fs.rename', 'fs.writeTextFile',
      // R503：host.restoreSnapshot（A7 前半刀·全刀翻案——快照回写逃生门（R327），每枪过 HITL）。
      // R506：host.initProject（A8 工程初始化——幂等建 .vv 骨架两件（project.json＋.gitignore 模板），零参免审批（fs.createFile 先例），mcp-only，回 {created, kept}（根相对名），两壳同臂）。
      'host.copyToSandbox', 'host.importLegacyData', 'host.initProject', 'host.restoreSnapshot', 'host.saveExportFile', 'host.setConfig', 'host.setDocBindings',
      // R502 A1：sim.* 六颗（画布仿真族——sideEffects=process：驱动活画布执行、⛔ 落盘；回程＝canvas_ack 回执等待表，两壳同臂）。
      'sim.toggle', 'sim.step', 'sim.reset', 'sim.speed', 'sim.wave', 'sim.inputs',
      // 沙盒观察三颗（snapshot/setInputs/readWave——同族回程；宿主固定点名 sandbox，path 必填）。
      'sim.snapshot', 'sim.setInputs', 'sim.readWave',
      // R250／#176：T3 逃生舱 sys.exec（契约 sideEffects=process、mcp 面在册）——旧册漏它是因为它当时是
      // 注册表**末条目**（`},];` 让上面那把条目切片正则收不到末条，2026-11-04 读面收敛时把末条
      // 终止符改成 `},\n];`＝末条目从此进切片，这颗陈旧漏登当场显形）。
      // #13 P3-e：user.* 写面三颗（installTool/rollbackTool/uninstallTool——自建工具机制上桌）。
      // R489：circuits.patchCell（设计稿 §5 属性级回写——两壳同臂写面）。
      // R492：sys.reloadHost（§8.4-1 宿主重启——契约 sideEffects=process，两壳同臂写面）。
      // R493：sys.runTests（§8.4-2 测试窄门——契约 sideEffects=process，两壳同臂写面）。
      // R507：circuits.editGraph/circuits.undoEdit（33 号档 §2 A3 整图编辑——手术批＋按号盖回，两壳同臂写面）。
      'sys.exec', 'sys.reloadHost', 'sys.runTests', 'user.installTool', 'user.rollbackTool', 'user.uninstallTool'];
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
    // 真分岔两颗：host.saveExportFile＝契约 `string|false` 那支 `false`＝"用户在保存对话框取消"——弹框只发生在
    // 桌面**人面**（protocol::save_export_ui，§4#2 下半颗 R211）；本表（桌面 MCP 注册表＝agent 直调）⛔ 弹框 ⇒
    // 那支在这张表里永不出现（R170 反尺：没人在显示器前面）；
    // sys.selfCheck（R201/#156）＝两壳各交自己的事实：扩展壳有 registry 运行期词表（registeredTools/pendingHandlers）与
    // 缓冲批量落盘机制（audit.ready/pending/lost），桌面⛔ 这两族（静态表＋一行一写）；共有维（drift/override/grants/verdict）语义对齐。
    // host.saveExportFile 曾是名单里的一颗（桌面回路径、扩展壳回 string|false）。R299／#192 把两面折成同一颗对象
    // ⇒ 名单要销账：留着过期条目＝这把闸养瞎（下面那条反向判据专门抓这件事）。
    const KNOWN_DIV = ['sys.selfCheck'];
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
    expect(rs, '身份两颗⛔ 硬编码回 ui（MCP 线＝agent/mcp，R154 分维）').toMatch(/"agent",\s*"mcp"/);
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

  // ②-b（R590／#19 欠的那半颗 parity 钉）：门面写**审阅面**这颗 op 双端同形。
  // 由来＝R585 交账时立的任务口径「双端 parity 钉：tauriMirror.test.ts 与 shared 形状表要同位加这颗
  // op（⛔ 单边加＝同一事实两份账长两个样，#211 教训）」。桌面那半长在 `mcpserver.rs`（写前
  // `write_diff_preview` → `write_review_event` → `emit("vvh-message", …)`），扩展那半长在
  // `toolRegistry.ts:484-503`（同一份 shared 守卫）+ `dispatch.ts:126-129`（postMessage）。
  // 这颗尺问四件比"字面在场"更硬的事：信封三件套同名、事件体**键集逐颗同序**、尺寸帽同数、
  // 「不出卡」判据同一条（old 空／old==new）——任一端偷偷多一颗键或换一颗帽，前端那份认领账
  // 就只认得半张脸（表现为「写了却没审阅面」，正是要灭的那族静默分岔）。
  it('②-b 门面写审阅面 op 双端同形：同一条 push 信封＋同一份六键事件＋同一颗尺寸帽＋同一条不出卡判据', () => {
    const rs = read('src-tauri/src/mcpserver.rs');
    const disp = read('extension/src/dispatch.ts');
    const reg = read('extension/src/toolRegistry.ts');
    const shared = read('shared/writeReview.ts');
    const ledger = read('src/app/writeReviewLedger.ts');
    const KEYS = ['traceId', 'tool', 'rel', 'uri', 'old', 'new'];

    // 信封三件套（`vvh`/`op`/`event`）两颗名字面在场——⛔ 一端改成 `data`/`review`＝装载腿静默收不到
    expect(rs, '桌面 emit 的 push 信封不是 {vvh,push,op:writeReview,event} 这一形').toContain(
      '"vvh": "push", "op": "writeReview", "event": event');
    expect(disp, '扩展 postMessage 的 push 信封与桌面不同形').toContain(
      "{ vvh: 'push', op: 'writeReview', event: review }");

    // 事件体键集**逐颗同序**（Rust 的 json! 字面 ⇄ shared 的 interface）——切片只取 `write_review_event`
    // 那颗函数体（全文件第一发 `Some(json!({...}))` 是别的臂，抓错＝拿空气对账）
    const evStart = rs.indexOf('fn write_review_event');
    expect(evStart, 'Rust 半边没有 write_review_event（那颗构造器被搬走＝本闸要么随行要么恢复）').toBeGreaterThan(-1);
    const evBody = rs.slice(evStart, rs.indexOf('\n}', evStart));
    const rustEvent = evBody.match(/Some\(json!\(\{([^}]*)\}\)\)/)?.[1] ?? '';
    expect([...rustEvent.matchAll(/"(\w+)":/g)].map((m) => m[1]), 'Rust 事件体键集/键序与形状表分岔')
      .toEqual(KEYS);
    const ifStart = shared.indexOf('export interface WriteReview');
    const iface = shared.slice(ifStart, shared.indexOf('}', ifStart));
    expect([...iface.matchAll(/(\w+):\s/g)].map((m) => m[1]), 'shared 形状表改了序（Rust 半边没跟）')
      .toEqual(KEYS);

    // 尺寸帽同数（200KB）——一端抬帽＝另一端把该挡的大档当审阅面递进账（账帽 64 也压不住字节）
    expect(rs, '桌面 WRITE_DIFF_CAP 不再是 200 * 1024（shared 那半没跟着动）').toContain('const WRITE_DIFF_CAP: usize = 200 * 1024;');
    expect(shared, 'shared WRITE_REVIEW_SIZE_CAP 不再是 200 * 1024').toContain('WRITE_REVIEW_SIZE_CAP = 200 * 1024');

    // 「不出卡」判据同一条：新建档（old 空）与零变化（old==new）两态两端都不交
    expect(rs, 'Rust 半边松了 old 空/同文那道闸＝扩展壳会收到一份没法审阅的审阅').toMatch(/if old\.is_empty\(\) \|\| old == new \{\s*return None;/);
    expect(shared, 'shared 半边松了同一道闸').toContain("if (e.old === '' || e.old === e.new) return null;");

    // 扩展那半确实走 shared 守卫（⛔ 自己另写一份对质条件）
    expect(reg).toContain("import { writeReviewOf, type WriteReview } from '../../shared/writeReview';");
    expect(reg).toContain('review = writeReviewOf({');
    // 装载腿只此一处（认领账），两壳共用——⛔ 第二份消费端
    expect(ledger).toContain("d.op !== 'writeReview'");
  });

  // ②-c（R590／#19 的动手侧事实）：扩展壳 rpc 名册里没有 `readAnyText`／`deletePath`，只有
  // `readSource`＋`writeTextFile`——这正是 `src/app/reviewIo.ts` 要按 PROVIDER_CAPS 分岔的原因。
  // 名册动了这格就红（加进名册＝审阅面的对质腿/删档腿在扩展壳该跟着放开；摘掉＝反过来说清）。
  it('②-c 审阅面动手腿的射程：扩展壳名册在册 readSource/writeTextFile，readAnyText/deletePath 不在（deskLocal）', () => {
    const disp = read('extension/src/dispatch.ts');
    const at = disp.indexOf('export const RPC_METHODS');
    expect(at, 'dispatch.ts 找不到名册声明（搬走了要同批改本闸）').toBeGreaterThan(-1);
    const roster = disp.slice(at, disp.indexOf('] as const', at));
    const names = [...roster.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map((m) => m[1]);
    expect(names.length, '名册抽出来是空的＝切片抓错地方（拿空气对账）').toBeGreaterThan(10);
    expect(names).toEqual(expect.arrayContaining(['readSource', 'writeTextFile']));
    for (const deskOnly of ['readAnyText', 'deletePath', 'childrenOf', 'createFile', 'renamePath', 'copyPath', 'readSources']) {
      expect(names, `扩展壳名册长出 deskLocal 那颗 ${deskOnly}＝PROVIDER_CAPS 与 reviewIo 要同批随行`)
        .not.toContain(deskOnly);
    }
  });

  // ③ agent 后端集等式（R344：TS 执行面摘除后＝SPA 类型面 = Rust 执行面两向）
  it('AgentBackend 两向同源：SPA 类型面 = Rust 执行面，mock/aider/claude/opencode 一颗不多不少', () => {
    const spa = [...(agentHost.match(/export type AgentBackend = ([^;]+);/)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort();
    const rustIds = [...new Set([...rsAgent.matchAll(/AgentBackend::(\w+) => "([a-z]+)"/g)].map((m) => m[2]))].sort();
    // R200／#115 后半：`set_config` 那三臂 `Some("aider") => AgentBackend::Aider` 被收成一颗 `from_id`（名册当资格、
    // 枚举臂只做拼法）——这颗尺的针跟着搬到 `from_id` 的反查三臂上（⛔ 让"我改了实现而旧针读空"当成通过）。
    const rustCtor = [...new Set([...rsAgent.matchAll(/"([a-z]+)" => Some\(AgentBackend::(\w+)\)/g)].map((m) => m[1]))].sort();
    // Agent 地基线批①名册加员 opencode：三处字面同步（SPA 联合／Rust id()／Rust from_id）。
    expect(spa, 'SPA 类型联合抽取退化为空集').toEqual(['aider', 'claude', 'mock', 'opencode']);
    expect(rustIds, 'Rust `id()` 那三臂与名册分岔').toEqual(['aider', 'claude', 'mock', 'opencode']);
    expect(rustCtor, 'Rust `from_id` 的反查与 `id()` 不同名＝一颗念得出来、另一颗认不回去').toEqual(['aider', 'claude', 'mock', 'opencode']);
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
    for (const k of ['sourceKind', 'sourcePath', 'sourceError', 'ignored'])
      expect(body, `回包缺 ${k} 这颗`).toContain(`"${k}"`);
    // editorFontSize（2026-11-06·P0-3a）：桌面省键在册——契约 `?:number`＝可缺席，而恒 null 在场＝
    // mcp 面那把值型尺（在场就要对型）当场红＋「缺席/没这档事」分不开；消费者 settingsStore 只认
    // typeof number＝零读者损失。钉的问法随改：⛔ 再 insert 那颗键（注释提及不咬——只查 insert 串）。
    expect(body, 'editorFontSize 省键在册（恒 null 回潮＝本钉红）').not.toContain('insert("editorFontSize"');
    const rustKeys = [...new Set([...proto.matchAll(/VVSpec \{\s*key: "([^"]+)"/g)].map((m) => m[1]))].sort();
    expect(rustKeys.length, 'Rust 折叠表的键数⛔ 是零（尺聋）').toBeGreaterThanOrEqual(14);
    expect(rustKeys, '两壳的折叠表键集分岔').toEqual(VV_SPECS.map((s) => s.key).sort());
    const rustSects = [...new Set([...proto.matchAll(/VVSpec \{\s*key: "[^"]+",\s*sect: "([a-z]+)"/g)].map((m) => m[1]))].sort();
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

  // R233／#135 收尾：写面**载荷形状**那道闸在两壳各有一句（桌面＝`protocol.rs` 的 `arg_arr`／`arg_str`，
  // 扩展壳＝`dispatch.ts` 的 `needArray`／`needStr`）。实现分家是既定的架构（RPC 线两边各一套实现体），
  // 但**同一颗拒单⛔ 能有两个说法**——用户/agent 拿到的那句话就是这条线的接口，两壳异文＝账⛔ 能并读（R165 那一族）。
  // ⚠ 射程：只钉**两壳都真说得出**的那三句。顶层实参错类型不在其中——扩展壳由执行器的②′先拦（句子由 schema
  // 模板给：「实参类型不合：files（schema 声明的类型对不上）」），桌面由实现体拦（「的 files 要数组，交来字符串」）：
  // 同一颗 BAD_ARGS、都点名那颗键，两句⛔ 逐字相同。那条分岔用行为判据钉（`extensionHost.test.ts`），⛔ 拿文本尺假装同文。
  it('写面载荷的拒单句子两壳同文（缺清单／缺正文／错类型那三句两壳都真说得出）', () => {
    // Rust 那半边只读**生产域**：本档自己的测试模块里写着这三句的 needle（`contains('缺 content')` 那种断言），
    // 整档读＝生产改了话、测试里那份旧话替它顶包＝尺聋（名册 902／905 那一族，M4 那条臂当场抓到）。
    const full = read('src-tauri/src/protocol.rs');
    const rs = rustProdDomain(full);
    expect(rs.length, '生产域读空＝切法漂了（分隔串换了要先改这里）').toBeGreaterThan(2000);
    const ts = read('extension/src/dispatch.ts');
    const PHRASES = [
      '（数组；这批一颗都没有就显式交 []，不凭空缺着）',   // 载荷整颗没说
      '真要一串空的就显式交',                             // 「没说」与「说了是空的」分家那半句
      '要字符串，交来',                                   // 逐颗正文／名字的类型闸
    ];
    for (const phrase of PHRASES) {
      expect(rs, `桌面缺那句「${phrase}」＝两壳对同一颗枪交回两种话`).toContain(phrase);
      expect(ts, `扩展壳缺那句「${phrase}」＝两壳对同一颗枪交回两种话`).toContain(phrase);
    }
    // 非空正件：三句都要真在案（清单漂了先在这里喊，⛔ 让循环空转当绿）
    expect(PHRASES.length, '句子名册空了＝这颗对账⛔ 问任何东西').toBeGreaterThanOrEqual(3);
  });

  it('#110：文档读盘失败不许折成空图，且桌面失败回执有人接', () => {
    const docApp = read('src/doc/DocApp.tsx');
    const fake = read('tests/_dochost.cjs');
    expect(protoProd, '读盘回落臂又造了一份空图（坏 UTF-8／缺席会被当成合法空文档）')
      .not.toContain('unwrap_or_else(|_| r#"{"cells":[]}"#.to_string())');
    expect(protoProd, '桌面读盘失败必须显式回执，⛔ 静默／⛔ 冒充 revert').toContain('"op": "docReadFailed"');
    expect(docApp, 'DocApp 没接桌面读盘失败回执').toContain("d.op === 'docReadFailed'");
    expect(fake, '假宿主没演读盘失败＝屏幕失败态没有证人').toContain("op: 'docReadFailed'");
    expect(docApp, '合法空正文与缺正文必须继续分开（#134 的坏信封闸不许被拆）')
      .toContain("const docName = d.docName || 'circuit.djs';");
    expect(docApp, '合法空正文与缺正文必须继续分开（#134 的坏信封闸不许被拆）')
      .toContain("activeRef.current = { name: docName, content: d.content ?? '' };");
    expect(protoProd, '合法空正文与缺正文必须继续分开').toContain('"edit" => DocAct::Edit(msg.get("content").and_then(|v| v.as_str()))');
    expect(protoProd, '开档效应读失败必须回 HANDLER_ERROR，⛔ 假报 opened').toContain('(fx.open_doc)(&rel).map_err(|e| errf("HANDLER_ERROR", e))?');
    const mcp = read('src-tauri/src/mcpserver.rs');
    expect(mcp, 'MCP openDoc 没接开档效应的失败').toMatch(/host\s*\.open_doc\(&rel\)[\s\S]{0,180}?\.map_err/);
  });

  // ⑥ R162 文档通道双壳同源。这颗闸的由来＝R161 的实坏：Rust 的 `vvh_request` 只按 RPC 解信封，
  //    DocApp 每 300ms debounce 发的 `{vvh:'doc',op:'edit'}` 因此落到 `未知方法: ` ⇒
  //    **桌面壳里编辑全部丢掉、且回包 id="" 没人认领 ⇒ 屏上一个错都不报**。
  //    名册等式（①）拦不住这一族：两颗都"在账"，坏的是**信封按 vvh 分道**这一层。
  it('文档通道双壳同源：入向三颗（ready/edit/completeBindings）＋出向六颗（init/revert/siblings/bindingsWritten/editRefused/bindingsWriteFailed）', () => {
    const custom = read('extension/src/customEditors.ts');
    const docApp = read('src/doc/DocApp.tsx');
    // Rust：分道（route 把 doc 交出去，⛔ 进 RPC 方法表）+ 三条入向 op + 六条双壳出向 op
    // （`editRefused`＝R200／#140 新加的那颗：策略拒⛔ 能复用 `revert`——那一支的语义是"盖回磁盘真值"，
    //  而策略拒时盘上⛔ 动过、用户画布上那份还在；混用＝替用户把工作删了。）
    // #110 的 `docReadFailed` 是桌面专属回执，归上一格与假/真宿主出向名册，⛔ 塞进双壳六颗。
    expect(proto).toContain('"doc" => Route::Doc');
    expect(proto).toContain('Route::Doc => doc_channel');
    expect(proto).toContain('"ready" => DocAct::Ready');
    expect(proto, 'Rust doc 通道⛔ 吃 edit（＝编辑不落盘，R161 那个坏形状回来）').toContain('"edit" => DocAct::Edit');
    expect(proto, 'Rust doc 通道⛔ 吃 completeBindings（＝桌面那颗「写全配置」是哑按钮，R167e）').toContain('"completeBindings" => DocAct::CompleteBindings');
    for (const op of ['init', 'revert', 'siblings', 'bindingsWritten', 'editRefused', 'bindingsWriteFailed']) {
      expect(proto, `Rust 出向⛔ 发 ${op}（扩展壳会发＝两壳射程不等）`).toContain(`"op": "${op}"`);
      expect(custom, `扩展壳⛔ 发 ${op}（漂移的另一半：只补桌面壳也红）`).toContain(`op: '${op}'`);
      // 画布那一头也得认这句——宿主会发、消费者⛔ 接＝消息在半路没人领（R161 的 id="" 黑洞同族）
      expect(docApp, `DocApp ⛔ 接 ${op}`).toContain(`'${op}'`);
    }
    // R200／#140：这条线在**动盘之前**问闸②前半——两壳各两处（`doc:edit` 与 `doc:completeBindings`）。
    // ⚠ 桌面那颗 `doc_channel` 拿的是 AppHandle＋State，cargo 侧⛔ 可能在单元测试里驱动它，
    //   所以这两行**本批目前唯一**能抓到"桌面又回到⛔ 问闸就写盘"的证人（行为档＝仍欠一次真机／活闸，见 CHANGELOG 束15「开放」）。
    expect(proto, 'Rust doc 通道⛔ 问闸就落盘＝#140 的缺陷本体回来').toMatch(/if doc_line_closed\(\s*app,\s*state,\s*&trace,\s*"edit"/);
    expect(proto, '桌面那颗「写全配置」⛔ 问闸（同一条线的第二颗写面，漏一颗＝半个闸）').toMatch(/if doc_line_closed\(\s*app,\s*state,\s*&trace,\s*"completeBindings"/);
    const asks = custom.split("channelOpen('doc')").length - 1;
    expect(asks, `扩展壳问闸的地方是 ${asks} 处（两颗写面各一处；少于 2＝这条线只裁了一半）`).toBeGreaterThanOrEqual(2);
    expect(custom, '扩展壳这条线的账⛔ 再是零（旧版无痕＝同一次写盘两壳两种账）').toContain("ref: 'doc:edit'");
    // 两颗写面都得说得出"被拒的是哪一条"（`refused` 那颗字段＝用户屏幕上那句话的唯一出处）
    expect(custom, '扩展壳 `doc:edit` 被拒时⛔ 报是哪一条（屏幕上那句会指错东西）').toContain("refused: 'edit'");
    expect(custom, '扩展壳那颗「写全配置」被拒时⛔ 报是哪一条').toContain("refused: 'completeBindings'");
    expect(read('tests/_dochost.cjs'), '假宿主⛔ 演这颗被拒（屏幕上那一档就量不到，尺⑮也会判"真宿主会发而假宿主从不演"）').toContain("op: 'editRefused'");
    // R273／#188：那颗"绑定表落盘失败"的回执也得有假宿主演得到的一形——否则屏幕上这张新脸⛔ 有闸门量得着
    //（R167e 那族实坏就是"假宿主会发而真宿主⛔ 认"／反过来"真宿主会发而假宿主⛔ 演"同样算射程不等）。
    const fake = read('tests/_dochost.cjs');
    expect(fake, '假宿主⛔ 演落盘失败那一形').toContain("op: 'bindingsWriteFailed'");
    expect(fake, '失败那一支⛔ 许照发成功回执（一句谎就把提示条自灭了）').toMatch(/if \(s\.failBind\)[\s\S]{0,320}?return;\s*\}\s*\n\s*pushBindingsChanged\(\);/);
    // R274／#189：对话框那条路（RPC `setDocBindings`）的失败此前只活在 `console.warn` 里——宿主 R272 已把错误
    // 交进带码信封，画布却用 fire-and-forget 的形状把回包丢了＝"按了确定、盘上没变、屏幕上什么都没有"。
    const docAppBind = read('src/doc/DocApp.tsx');
    expect(docAppBind, '那颗绑定的失败没接到画布上那张脸＝回包又被扔掉了').toContain("setBindFail(t('这条绑定没写成");
    expect(docAppBind, '画布⛔ 接住那颗失败＝把"⛔ 看得见"改成"⛔ 听得见"（同一种下落的两副脸）').not.toContain("hostFire('Failed to save doc bindings'");
    expect(read('src/lib/host/host.ts'), '`hostFire` 还在（别的尽力而为照旧用它）＝这颗改的是**这一处**的接法，⛔ 拆公共出口').toContain('export function hostFire(');
    // R299／#192：同一颗回包的**成功那一支**此前也被丢掉（契约 returns 明说＝那张表的根相对名）。
    // 三颗各钉一维：① 那句上屏 ② 稳定锚（活闸 [18] 按它认元素，⛔ 吃上屏文案＝#153）③ 那份文档还没落盘那一支⛔ 再静默。
    expect(docAppBind, '宿主交回的那颗落点又被扔掉＝放了⛔ 有人读的键（契约 returns 明说了那颗）')
      .toContain("flashNote(t('这条绑定写进了");
    expect(docAppBind, '那条落点没了稳定锚＝活闸只能按文案找它（#153 那一族）').toContain('data-doc-bindsaved');
    expect(docAppBind, '「这份文档还没落到盘上」那一支又变回静默 return＝用户读到"绑定会留着"而盘上⛔ 一颗字节没动')
      .toContain("setBindFail(t('这条绑定只在眼前这一回有效");
    expect(fake, '假宿主⛔ 演那颗 RPC 回包的失败形＝画布那张红条⛔ 有浏览器腿证人可以量（两形都要备：通道面的 `failBind`・RPC 面的 `failBindTable`）').toContain('if (s.failBindTable)');
    // R275／#190：那张红条终于有浏览器腿（`tests/r154-dochost-persist-gate.cjs` 的 [8]～[13]）。活闸吃的三颗锚与
    // 那颗读数字段一旦被人摘掉，活闸会退化成"按上屏文案找元素"（#153 那一族）或直接空转——而这件事⛔ 有别的尺看得见。
    expect(read('src/components/SandboxCanvas.tsx'), '「写全配置」那颗按钮没了稳定锚＝活闸只能按文案找它').toContain('data-doc-fix-all');
    expect(docAppBind, '那张红条的收条没了稳定锚＝活闸量不到"点得掉"那一格').toContain('data-doc-bindfail-dismiss');
    expect(read('src/components/SandboxSidebar.tsx'), '部件与内置器件挂两颗不同锚（`data-part-name`／`data-gate`）＝活闸的选择器⛔ 换族').toContain('data-part-name={g.name}');
    expect(fake, '那颗假宿主的读档交不回"那张表落没落"＝正件格与失败格分不开（只看得见屏幕）').toContain('tables: (h.hist.tables || []).slice()');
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
    // 种子钉要圈进 newDoc 本体：同串还出现在测试种子与夹具里，全文件 toContain 在本体漂移时照绿
    // ＝无牙钉（R326 深测变异 C 实测抓到）。按 `fn new_doc_at` 唯一定义锚切到下一个顶层 `fn `，
    // 切片内逐字钉——本体怎么改都逃不出这颗。
    const ndStart = proto.indexOf('fn new_doc_at');
    const nd = proto.slice(ndStart, proto.indexOf('\nfn ', ndStart + 1));
    expect(nd, '种子要落在 newDoc 本体里（本体外的同串产地救不了这颗钉）').toContain('r#"{"cells":[]}"#');
    expect(dispatch).toContain(`'{"cells":[]}'`);
    expect(proto).toMatch(/format!\("\{raw\}\.djs"\)/);
    expect(dispatch).toMatch(/`\$\{raw\}\.djs`/);
    // R325／#193①：空串 name 的回落口径两壳同落——扩展壳 `|| 'circuit'` 旧落点本就如此；桌面旧形会把
    // 空串补成 .djs 在工程根造一颗点缀档（必填闸只管在场，空串也算在场＝形状在臂里管）。
    expect(proto).toContain('if raw.is_empty() { "circuit" } else { raw }');
    expect(dispatch).toContain(`(args as any).name || 'circuit'`);
    expect(proto, '人面建档臂要路由到 _at 本体（desktop 回调已整颗拆除）').toContain('"newDoc" => new_doc_at(root, args, fx)');
  });

  // ⑧ 无桥/裸 CLI 那一刻必须**上屏**。这颗闸管的是"话与实现齐不齐"：
  //    统一调用层的闸与账只在桥在场时成立；桥缺席而屏上仍显示"agent 正在干活"＝假安全。
  //    旧实现只在 console 留一句 warn（用户与面板都看不见），桌面壳当时更是按构造连不上桥（§4#14）。
  //    R344（用户硬尺②）：扩展壳⛔ 再起 agent 后端 ⇒ 这颗闸变**桌面单侧**（面板＝桌面壳的 ChatPanel）。
  it('桥缺席＝桌面把"无闸无账"这句话发到面板（⛔ 只写 console；R344 扩展壳不再起后端）', () => {
    const rs = read('src-tauri/src/agent.rs');
    // R188 之后那句不再是"裸 CLI 一律无闸无账"，而是**按姿态现算**（默认档已摘原生写面＝它根本改不了文件）。
    // Claude 的 acceptEdits／显式摘桥由专用 notice 优先覆盖，避免再念"桥已就位"；其余后端仍按 posture 派生。
    expect(rs).toContain('let mcp_notice = if matches!(cfg.backend, AgentBackend::Claude) {');
    expect(rs).toContain('let posture_line: Option<String> = if let Some(line) = mcp_notice {');
    expect(rs).toContain('if let Some(line) = posture_line {');
    expect(rs.slice(rs.indexOf('if let Some(line) = posture_line {'), rs.indexOf('if let Some(line) = posture_line {') + 900)).toContain('"vvh": "push"');
    // R188 安全默认・2026-11-25 接管批钉形升格：旧裸串尺误伤 opencode posture 的合法映射臂
    // （用户显式设 bypassPermissions＝自己点过头，full_access 守卫下映射合法）。语义尺两维：
    // ① 缺省档必须落 "default"；② 任何 `"bypassPermissions".to_string()` 行须有 full_access 守卫同行/前导行。
    expect(rs, '缺省档位＝default（R188 安全默认）').toContain('unwrap_or_else(|| "default".to_string())');
    const blines = rs.split(/\r?\n/);
    const bypassHard = blines.filter((l, i) => l.includes('"bypassPermissions".to_string()')
      && !(blines[i] || '').includes('full_access') && !(blines[i - 1] || '').includes('full_access') && !(blines[i - 2] || '').includes('full_access'));
    expect(bypassHard, 'bypassPermissions 只许出现在显式档映射臂（无 full_access 守卫＝硬编默认）').toEqual([]);
    // 那句话必须点到同一件后果（账本路径＝后果的那颗可核实的落点）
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
    // R331：头注释提过这名字＝替真接线答到——改钉接线那一整行。
    expect(glue, '绑定表要接宿主那颗（R152 权威语义的一半）').toContain('bindingsFor: async (doc) => (await getHost()).getAllBindings(doc)');
    expect(glue, '编译前只补入口目录配置（不下发 root/path/value）').toContain("rpc<{ done: string[] }>('materializeBindings', { doc: srcRel, configOnly: true })");
    expect(glue, '缺失绑定逐层复用既有 materialize').toContain('bridgeMaterializeBindings(srcRel)');
    expect(proto, '桌面 configOnly 只走保形补表').toContain('if args.get("configOnly").and_then(Value::as_bool) == Some(true)');
    expect(proto, '桌面补表复用 ensure_dir_meta').toContain('ensure_dir_meta(root, &dir)?;');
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
    // ⚠ R273：这两把禁项式先抹注释再扫。撞上的一次是我自己写的说明句「`return Err(e)`＝前缀仍由构造保证」——
    //   说明里引用旧形，被这把尺当成一颗**真站点**抓红（名册 1036／486 同一族：普查只许咬可执行码）。
    //   抹掉注释⛔ 让尺变聋：下面那颗反件钉着"真代码里那一形照旧会被抓"。
    // ⚠ H2（卷七十九）：`HitShapeRejection` 进豁免清单＝`unknown_method(` 同族先例——那是**内型 Result**
    //   （shape_hit 的拒单脸 struct，非协议失败串），由调用方转 errf(BAD_ARGS)／editRefused(badHits)，
    //   前缀保证在那一头仍在。
    const protoCode = proto.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const rawReturns = [...protoCode.matchAll(/return Err\((?!errf\(|unknown_method\(|HitShapeRejection\b)/g)];
    expect(rawReturns, `Rust 有 ${rawReturns.length} 处 return Err ⛔ 走 errf（前缀会漏）`).toEqual([]);
    const rawMapErr = [...protoCode.matchAll(/\.map_err\(\|e\|(?!\s*\{?\s*errf\()/g)];
    expect(rawMapErr, `Rust 有 ${rawMapErr.length} 处 map_err ⛔ 走 errf`).toEqual([]);
    // 反件（⛔ 恒真＝名册 411）：真代码里那一形照旧咬得到；而注释里同一串被抹掉后⛔ 算站点（本批那颗自坏的形状）
    expect(/return Err\((?!errf\(|unknown_method\()/.test('    return Err(format!("boom"));'), '谓词聋了＝禁项式空跑').toBe(true);
    expect(/return Err\(/.test('// `return Err(e)`＝说明句'.replace(/(^|[^:])\/\/[^\n]*/g, '$1')), '注释⛔ 被抹掉＝这把尺还在替我的说明报错').toBe(false);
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

  // ⑬ R166 两颗**写面回吐落点**双壳同源（§4#2 上半颗）＋R211 桌面人面的原生另存框（§4#2 下半颗）
  //    ＋R212 一键开目录（§4#2 收尾）。
  //    坏形状的样子＝一边回路径、一边回 true/null：落点这句话只能长在返回值上，一边哑巴 ⇒ 那句恒空。
  //    顺带钉两件事：绑定表名只许一颗主人（改名＝桌面壳在同一份工程里读出一张空表），
  //    以及"这是不是桌面壳"只许一颗探测（那句话的措辞按壳分岔，散写三处迟早分家）。
  it('两颗写面在两壳都交回落点（⛔ true／null 哑巴）；表名与壳探测各一颗主人', () => {
    const files = read('extension/src/sandboxFiles.ts');
    const iface = read('src/lib/host/host.ts');
    // 接口声明＝这句话的射程
    expect(iface, '另存为声明 Promise<string | false> ⇒ 一颗 false 兼说"用户取消"与"落点是假值"，调用方分不开').toContain('saveExportFile(bytes: Uint8Array, defaultName: string, mime: string): Promise<ExportReceipt>');
    // R299／#192：三颗各说一件事——声明里少任一颗＝那一维又回到"没人答得出"
    expect(iface, 'ExportReceipt 声明漂移（savedAs/cancelled/snapshot 三颗必须同时在）')
      .toMatch(/export interface ExportReceipt \{ savedAs: string \| null; cancelled: boolean; snapshot: number \| null \}/);
    expect(iface, '写表声明回 void ⇒ 画布问"写到哪张表"没人答得出').toContain('setDocBindings(docName: string, bindings: Record<string, string>): Promise<string>');
    // TS 半颗：两处 return 都交路径，⛔ 回 true
    expect(dispatch, '另存为回 true＝把刚落盘的名字丢了').not.toMatch(/writeFile\(target, bytes\);\s*\n\s*return true;/);
    expect(dispatch, '人面回包⛔ 回落点（R166 那一维⛔ 因对象化而退场）').toContain('return { savedAs: rootRel(projectRoot(context), target), cancelled: false, snapshot: snap };');
    expect(dispatch, '取消那支⛔ 被折成"落点是假值"（cancelled 要单独说）').toContain('return { savedAs: null, cancelled: true, snapshot: null };');
    // R300：agent 面那颗 `snapshot` 的值由**写盘主人**交回，⛔ 在调用点写死一颗 null
    //（编的值与接的值形状全同，只有"让位规则变了"那天才分得开——桌面 `save_export` 同一口径，名册 814「桩收下参数⛔ 记流水」的反面）
    expect(dispatch, 'agent 面没接 writeWithSnapshotFs 的返回值＝这颗键的来源断了').toContain('const agentSnap = await writeWithSnapshotFs(');
    expect(dispatch, 'agent 面回包⛔ 报接来的版号').toContain('return { savedAs: finalName, cancelled: false, snapshot: agentSnap };');
    expect(dispatch).toContain('const table = await setDocBindings(');
    expect(dispatch).toContain('return table;');
    // Rust 半颗：同两臂（按**函数体**问，⛔ 拿全文的 `Ok(Value::Null)` 当反件——那头还有别的 no-op 臂。
    // 收口取 `\n}`＝顶格那颗：内部块都缩进 4 格，用 `\n {4}\}` 会在 `else { … }` 那格就截断——本批第一跑实测）
    // R320 族（2026-11-07 差分台桌面翼）：`save_export` 本体已化 `_at`（root＋push 回调），
    // `fn save_export(app,…)` 是薄壳委托——本体锚指 `_at`，薄壳钉委托行（rsSetShell 同先例）。
    const rsSave = /fn save_export_at[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    const rsSaveShell = /pub\(crate\) fn save_export\([\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    const rsSet = /fn set_doc_bindings_at[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    const rsTable = /fn write_doc_table_at[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    const rsSetShell = /pub\(crate\) fn set_doc_bindings\([\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    expect(rsSave, 'Rust 另存为本体（_at）函数体抽取失配（形状变了要同步改本闸）').not.toBe('');
    expect(rsSaveShell, 'Rust 另存为薄壳抽取失配').not.toBe('');
    expect(rsSet, 'Rust 写表那颗函数体抽取失配').not.toBe('');
    expect(rsSave).toContain('Ok(json!({ "savedAs": final_name, "cancelled": false, "snapshot": snap }))');
    expect(rsSave, 'snapshot 不是从写盘主人手里接的＝这颗键会随下一次改形悄悄变成编的（名册 854）')
      .toContain('let snap = crate::snapshots::write_with_snapshot(root, &path, bytes.as_slice())');
    expect(rsSaveShell, 'mcp 线薄壳⛔ 再自己写盘＝本体出了第二颗主人').toMatch(/save_export_at\(\s*&project_root\(state\),\s*&\|op\| push_desktop_op\(app, state, op\),\s*args,?\s*\)/);
    // R169：表名的主人从 set_doc_bindings 搬进两路共用的 `write_doc_table`（画布对话框与
    // 「写全配置」都交回同一张表名）——这句按**新形状**问，⛔ 让旧字面串把这条腿判死。
    // R320／#193①：两颗都化 `_at` 本体（root＋push 回调），`write_doc_table(app, state, …)` 那颗
    // 旧签名已随壳溶解退役；mcp 线那颗 AppHandle 薄壳改抱 `set_doc_bindings_at`（零行为差）。
    expect(rsSet).toContain('write_doc_table_at(root, push, doc_name, &incoming)');
    expect(rsSetShell, 'Rust 写表那颗 mcp 薄壳抽取失配（形状变了要同步改本闸）').not.toBe('');
    // bc058f5（绑定写 diff 账）起薄壳多带第四参（who/channel——「谁在哪条线改的」进审计明细）；
    // 钉的还是同一件事：薄壳只委托 set_doc_bindings_at，⛔ 自己写表。
    expect(rsSetShell, 'mcp 线薄壳⛔ 再自己写表＝表名出了第二颗主人').toMatch(/set_doc_bindings_at\(\s*&project_root\(state\),\s*&\|op\| push_desktop_op\(app, state, op\),\s*args,\s*\(crate::gates::SUBJECT_AGENT, "mcp"\)/);
    expect(rsTable, 'Rust 落表那颗函数体抽取失配').not.toBe('');
    // bc058f5 起落表多交第二元（diff 明细——同工程改表⛔ 弹卡但留账）；钉的还是「交回表名」那颗。
    expect(rsTable).toMatch(/Ok\(\(\s*table_rel,/);
    expect(rsSave, 'Rust 另存为回 true ⇒ 桌面壳那句话永远空').not.toContain('json!(true)');
    // §4#2 下半颗（R211）：桌面**人面**的原生另存框——与 #142 同一颗 tauri-plugin-dialog（⛔ 新依赖）。
    // blocking_save_file ⛔ 主线程（插件文档明写；主线程上＝事件泵被堵死、对话框永远不出）⇒
    // vvh_request 必须 command(async)（Tauri 文档：不带 async 的命令在主线程执行）；
    // agent 面（mcpserver 的 host.saveExportFile）⛔ 跟着弹框（R170 反尺：没人在显示器前面）。
    // R324／#193①：另存框/落点两半交 SpawnFx 效应缝——真身（blocking_save_file／落点记账）长在
    // vvh_request 的 fx 构造区一处（零行为差），`_at` 臂只吃 fx.pick_export／fx.record_landing。
    const rsUi = /fn save_export_ui_at[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    expect(rsUi, 'Rust 人面另存那颗函数体抽取失配（形状变了要同步改本闸）').not.toBe('');
    expect(rsUi, '人面另存臂没接效应缝＝另存框那半没人管').toContain('(fx.pick_export)');
    expect(rsUi, '人面另存成功没把落点交效应缝记账（写盘成功那一刻记，agent 面⛔ 记）').toContain('(fx.record_landing)');
    expect(rsUi, '取消被报成错＝画布把"用户取消"显示成"导出失败"').toContain('Ok(json!({ "savedAs": Value::Null, "cancelled": true, "snapshot": Value::Null }))');
    expect(rsUi, '人面成功那支⛔ 报落点（R166 那一维⛔ 因对象化而退场）')
      .toContain('Ok(json!({ "savedAs": export_display_name(root, &path), "cancelled": false, "snapshot": snap }))');
    expect(rsUi, '人面回 true ⇒ 落点丢（上半颗复发）').not.toContain('json!(true)');
    // R331：全档三处产地（本体／文档注释／自检）互相替答＝无牙——圈到 vvh_request 签名前
    // 那一小窗（async 属性紧贴签名），摘了标记当场红。
    const vvhSig = proto.indexOf('pub fn vvh_request');
    expect(vvhSig, 'vvh_request 签名抽不出来＝这把尺瞎（形状变了要同步改本闸）').toBeGreaterThanOrEqual(0);
    expect(proto.slice(Math.max(0, vvhSig - 200), vvhSig), 'vvh_request 回主线程＝blocking_save_file 死锁（对话框永远不出）').toContain('#[tauri::command(async)]');
    // 真身那半：fx 构造区（生产一处构造）——原生另存框与落点记账都在场才等于「人面真有那张框」。
    const fxZone = proto.slice(proto.indexOf('let fx = SpawnFx {'), proto.indexOf('let envelope = rpc_reply'));
    expect(fxZone.length, 'fx 构造区抽不出来＝这把尺瞎（形状变了要同步改本闸）').toBeGreaterThan(100);
    expect(fxZone, '原生另存框真身失踪＝桌面用户导出仍静默落工程根（§4#2 下半颗复发）').toContain('blocking_save_file');
    expect(fxZone, '人面另存成功没记落点＝reveal 永远 NOT_FOUND（按钮按了没反应）')
      .toContain('*state.last_export.lock().unwrap() = Some(');
    // R331：全档文本里自检 assert 引用同文＝替本体答到——剥掉自检区再钉。
    expect(protoProd, '人面那臂没走原生另存框（路由到 _at 本体）').toContain('"saveExportFile" => save_export_ui_at(root, args, fx, push)');
    expect(read('src-tauri/src/mcpserver.rs'), 'agent 面也弹框＝agent 一发在用户脸上弹模态（R170 复发）')
      .toMatch(/"host\.saveExportFile" => \{\s*crate::protocol::save_export\(/);
    // §4#2 收尾（R212·一键开目录）：导出成功告示条上的「打开所在目录」。闸＝无实参（桥上⛔ 传路径），
    // 落点只在宿主手里（写盘成功那一刻记）；agent 面（save_export）⛔ 记——agent 导出没有那条告示条。
    const rsReveal = /fn reveal_last_export_at[\s\S]*?\n\}/.exec(proto)?.[0] ?? '';
    expect(rsReveal, 'Rust reveal 那颗函数体抽取失配（形状变了要同步改本闸）').not.toBe('');
    expect(rsReveal, '会话里还没导出过＝NOT_FOUND 真话（⛔ 编一颗下落）').toContain('NOT_FOUND');
    expect(rsReveal, 'reveal 没接文件管理器效应＝按钮按了没反应').toContain('(fx.open_path)');
    expect(rsReveal, '⛔ wait：explorer 退出码不可信（成功也常回 1），wait 会把成功误报成错')
      .not.toContain('.wait(');
    expect(rsSave, 'agent 面也记落点＝揭示的可能是 agent 刚写的那颗（人面告示条按钮揭示人面下落）')
      .not.toContain('last_export');
    expect(proto, 'explorer /select 实参没有一颗主人（折反斜杠散写迟早分家）').toContain('fn explorer_select_arg(');
    // R331：自检 assert 引用同文＝替本体答到——剥掉自检区再钉。
    expect(protoProd, 'dispatch 没把那一发路由到 reveal（名册有、臂没有＝桌面壳静默失灵）')
      .toContain('"revealLastExport" => reveal_last_export_at(fx)');
    expect(dispatch, '扩展壳没记人面落点（reveal 臂永远 NOT_FOUND）').toContain('lastExportLanding = target.fsPath');
    expect(dispatch, '扩展壳 reveal 没走 workbench 的 revealFileInOS（那才是"亮出来"的主人）')
      .toContain('revealFileInOS');
    expect(dispatch).toContain("case 'revealLastExport':");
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
    // R331：夹具名在正文注释（两处）与自检文本里都出现＝替本体答到——改钉「吃档形」那一行
    // （cargo 臂里真正读夹具的 fs 调用；注释只说「我们同吃」而臂断了时，这颗要当场红）。
    expect(proto, 'Rust 臂⛔ 吃夹具（那半壳又变成没人对的镜像）').toContain('join("../shared/bindingsFixtures.json")');
    // R331：头注释提过夹具名＝替本体答到——改钉「吃档形」（那颗 readFileSync 的 join 形）。
    expect(witness, 'TS 臂⛔ 吃夹具').toContain("join(__dirname, '..', '..', 'shared', 'bindingsFixtures.json')");
    // 扩展壳只许 re-export（禁项按"函数声明"这一形打，⛔ 扫到调用点）
    expect(files).toContain('export { normalizePartName, resolveLayerValue, relFrom, dirChain }');
    for (const name of ['normalizePartName', 'resolveLayerValue', 'relFrom', 'dirChain']) {
      expect(files, `sandboxFiles 里又出现一份 ${name} 的私有实现（第二真源）`).not.toMatch(new RegExp(`function ${name}\\(`));
      expect(layer, `判据层⛔ 定义 ${name}`).toContain(`function ${name}`);
    }
    // Rust 两头都接到判据（写＝doc_layer_write，读＝layer_fold），并真的广播 bindingsChanged（§4#20）
    expect(proto).toContain('doc_layer_write(&existing');
    expect(proto).toContain('layer_fold(&mut merged, &rel, b)');
    // R331：全档两处同文 emit（另一处是开窗补播那颗机制）替写后广播答到＝无牙——圈到
    // complete_bindings 本体（写后广播只住这里），摘了那行当场红。
    const cbStart = proto.indexOf('fn complete_bindings(');
    const cbEnd = proto.indexOf('\nfn ', cbStart + 10);
    const cbZone = cbEnd < 0 ? proto.slice(cbStart) : proto.slice(cbStart, cbEnd);
    expect(cbZone.length, 'complete_bindings 本体抽不出来＝这把尺瞎（形状变了要同步改本闸）').toBeGreaterThan(500);
    expect(cbZone, '写完绑定表⛔ 广播 ⇒ 桌面活画布看不见自己刚写的表（§4#20）').toContain('"op": "bindingsChanged"');
    expect(proto, 'Rust 整段替换的老形状回来（obj["bindings"] = bindings）').not.toContain('obj["bindings"] = bindings;');
    // R169 第四族：「写全配置」的落表计划也住判据层，扩展壳只许调 completePlan（⛔ 再留一份 byName 去重）
    expect(Array.isArray(fx.complete) && fx.complete.length, 'complete 族空').toBeGreaterThanOrEqual(5);
    expect(layer, '判据层⛔ 定义 completePlan').toContain('export function completePlan');
    expect(files, 'sandboxFiles 没吃 completePlan＝落表判断又长回宿主里').toContain('completePlan(docRel, pairs');
    expect(files, 'sandboxFiles 里回来了第二份去重实现（byName）').not.toContain('byName');
    expect(proto, 'Rust⛔ 接 complete_plan（桌面那颗按钮又是哑的）').toContain('complete_plan(&doc_rel');
  });

  // ⑭-b 台账移交⑨ roles 段判据的"一份主人"钉（⑭ 同法）：契约正本 shared/rolesLayer.ts——
  //    问的是这套规则有没有又长出第二份：扩展壳⛔ 留私有 roles 迁移实现，桌面 Rust 镜像⛔ 改吃不到夹具。
  it('roles 段判据只有一份主人，且两壳都吃同一份夹具（⑨）', () => {
    const files = read('extension/src/sandboxFiles.ts');
    const layer = read('shared/rolesLayer.ts');
    const witness = read('tests/unit/rolesLayer.test.ts');
    const fx = JSON.parse(read('shared/rolesLayerFixtures.json'));
    expect(Array.isArray(fx.cases) && fx.cases.length, 'cases 族空＝两把尺同时空跑').toBeGreaterThanOrEqual(8);
    // 两颗消费者都点名同一份夹具（钉「吃档形」那一行——注释替本体答到＝无牙，R331 同族教训）
    expect(proto, 'Rust 臂⛔ 吃夹具（那半壳又变成没人对的镜像）').toContain('join("../shared/rolesLayerFixtures.json")');
    expect(witness, 'TS 臂⛔ 吃夹具').toContain("join(__dirname, '..', '..', 'shared', 'rolesLayerFixtures.json')");
    // 扩展壳的 roles 迁移只许调判据层（⛔ 再写一份私有实现）
    for (const name of ['rolesRekey', 'rolesRemove', 'rolesMoveAcross']) {
      expect(layer, `判据层⛔ 定义 ${name}`).toContain(`export function ${name}`);
      expect(files, `sandboxFiles 没吃 ${name}＝roles 随迁又长回宿主里`).toContain(name);
    }
    expect(files, 'sandboxFiles 里又出现一份 roles 私有判据（第二真源）').not.toMatch(/function roles(Rekey|Remove|MoveAcross|Put)\(/);
    // 桌面镜像在场＋两条 IO 壳真吃它（镜像被摘＝夹具尺照绿而行为漂——钉调用点那行）
    for (const name of ['roles_rekey', 'roles_remove', 'roles_move_across']) {
      expect(proto, `protocol.rs 缺镜像 ${name}`).toContain(`fn ${name}`);
    }
    expect(proto, 'roles_follow_rename 同层支没吃镜像').toContain('roles_rekey(&mut obj, &base_from, &base_to)');
    expect(proto, 'roles_follow_rename 跨层支没吃镜像').toContain('roles_move_across(&mut obj, &mut obj2, &base_from, &base_to)');
    expect(proto, 'roles_forget 没吃镜像').toContain('roles_remove(&mut obj, &base)');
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
    // Agent 地基线批①修：agent 事件流的 emit 正主在 agent.rs（mock/aider/claude 臂）与
    // agent_oc.rs（opencode sidecar 读线程）——假宿主加了 push/agent（r422 推入口），扫描面同补。
    const rust = proto.slice(0, cut) + '\n' + read('src-tauri/src/approval.rs') + '\n' + read('src-tauri/src/agent.rs') + '\n' + read('src-tauri/src/agent_oc.rs');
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

  // R215/#105/§4#3：jumpToSource 桌面臂不再是「回 Ok(Null) 而什么都没做」的哑巴臂——
  // 拒单路径 Rust 侧真打（protocol.rs 测试）；explorer 真开窗＝真机那半，⛔ 无头可证。
  // R324／#193①：explorer 那半交 SpawnFx 效应缝——真身（Command::new("explorer")）长在
  // vvh_request 的 fx 构造区一处，`_at` 臂只吃 fx.open_path。本闸钉源钉四件。
  it('jumpToSource 桌面臂源钉：哑巴字面量摘除＋真身接线在场（R215/#105）', () => {
    expect(proto, '"jumpToSource" => Ok(Value::Null) 回来了＝「报成功而什么都没做」复发（#105）').not.toContain('"jumpToSource" => Ok(Value::Null)');
    // R331：自检 assert 引用同文＝替本体答到——剥掉自检区再钉。
    expect(protoProd, '真身接线不见了（名册有、臂没有＝桌面壳静默失灵）').toContain('"jumpToSource" => jump_to_source_at(root, args, fx)');
    // R515：M5 给 jump_to_source_at 挂 refuse_link_escape 后 fn 头到 (fx.open_path) 的实距
    // 撑过 900——窗按现读实距校准（900→1200），射程（fn 头一段里要有接线/在场判断）不变。
    const jts = proto.slice(proto.indexOf('fn jump_to_source_at'), proto.indexOf('fn jump_to_source_at') + 1200);
    expect(jts.length, '真身抽不出来＝这把尺瞎').toBeGreaterThan(200);
    expect(jts, 'explorer 接线不见了＝按了没反应（哑巴臂只换了张脸）').toContain('(fx.open_path)');
    expect(jts, '在场判断不见了＝拒单/成功两路分岔坏').toContain('.is_file()');
    expect(jts, '⛔ wait：explorer 退出码不可信（R212 同款）').not.toContain('.wait(');
  });

  // R236/#171：写面名册那句拒单——两壳同一个口径：颗数各自由名册算（旧形状在两壳＋契约＋英文表各手打一遍「15 颗」，
  // 名册一变四处一起谎，而谎的那一处正好是用户唯一会读的那一处）。
  it('写面名册那句两壳同口径：颗数各自由名册算，⛔ 再手打「15 颗」（R236/#171）', () => {
    expect(proto, 'Rust 侧又手打那颗数').not.toContain('15 颗名册');
    expect(dispatch, 'TS 侧又手打那颗数').not.toContain('15 颗名册');
    // R331：自检 assert 引用同文＝替本体答到——剥掉自检区再钉。
    expect(protoProd, 'Rust 那句⛔ 接名册＝名册加了颗而句子还报旧数').toContain('名册（现 {} 颗）外的名字不能写');
    expect(dispatch, 'TS 那句⛔ 接名册').toContain('名册（现 ${VV_WRITEABLE.length} 颗）外的名字不能写');
    // 两壳共用的那半句逐字同文（⛔ 两种说法＝把用户支去改本来没错的那一维）
    const shared = '颗）外的名字不能写';
    expect(proto).toContain(shared);
    expect(dispatch).toContain(shared);
    // 只写不折那颗在两壳都管得到：⛔ 一侧收了而另一侧 NOT_FOUND（#155 那一族"同一份工程两种真值"）
    expect(proto, '桌面写面名册又少了那颗语言键＝它再变回只能手改档').toMatch(/\(\s*"language",\s*VVKind::Str/);
    const rs = read('shared/hostConfig.ts');
    expect(rs, 'TS 名册那颗的名单不见了＝与 contributes 分家').toContain("key: 'language', type: 'string', def: 'auto', enumOf: ['auto', 'zh-CN', 'en']");
  });
  // R280／#179：帽数是两份实现共读的一颗——数⛔ 漂。
  it('KEEP_SNAPSHOTS 同值钉：shared 主人 ⇔ Rust 字面（漂了＝两壳各按各的帽剪枝）', () => {
    const rs = read('shared/rollbackFacts.ts');
    const sp = read('src-tauri/src/snapshots.rs');
    const m = rs.match(/export const KEEP_SNAPSHOTS = (\d+)/);
    expect(m, 'shared 那颗帽失踪＝主人搬家没通知尺').not.toBeNull();
    // ⚠ 反向自证扫查（2026-11-07）实锤这颗钉的旧形是**子串答到**：TS 帽 20→2 时
    //   `'KEEP_SNAPSHOTS: usize = 20'.includes('KEEP_SNAPSHOTS: usize = 2')` 照绿（2 是 20 的前缀）。
    //   等值判必须带右边界（(?!\\d)），否则「TS 值是 Rust 值的前缀」那一族全数恒绿。
    expect(sp, 'Rust 字面与 shared 分岔').toMatch(new RegExp(`KEEP_SNAPSHOTS: usize = ${m![1]}(?!\\d)`));
  });
});
