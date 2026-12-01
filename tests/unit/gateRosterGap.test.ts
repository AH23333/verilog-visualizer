/**
 * R292：跑批名册的**差集**从此有一把尺（#181 那一族里"住仓库里"的那一半）。
 *
 * 现读起因：R290 顺手数到 `tests/` 里以 `-gate` 结尾的活闸形状与 `run-all.cjs` 的 `GATES` 名册差四颗，
 * 而"跑批全绿"这句话当时**听不出**少跑了谁——那四颗里有真漏登的（`r202`／`r150`，都绿、都有判定），
 * 也有真该留在名册外的（`qc-gate`＝纯复现档、`r116-compile-flow-gate`＝档头逐字写明不进）。
 * 两种下落以前只能靠人想起来；本档把"要么在名册、要么点名豁免并写理由"落成判据。
 *
 * ⚠ 豁免⛔ 是一句白名单：两颗豁免各自还要过**它自己的形状**（复现档⛔ 打印判定、SKIP 档档头那句话在场），
 *   否则豁免会变成"把漏登改名"的入口（与 #181 的"名册⛔ 是全集"是同一条病）。
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const SRC = readFileSync('tests/run-all.cjs', 'utf8');
const roster = new Set(((SRC.match(/const GATES = \[([\s\S]*?)\]/) || ['', ''])[1].match(/'[^']+'/g) || [])
  .map((s) => s.slice(1, -1)));
const gateFiles = readdirSync('tests').filter((f) => f.endsWith('-gate.cjs')).map((f) => f.replace(/\.cjs$/, ''));
const read = (n: string) => readFileSync(join('tests', n + '.cjs'), 'utf8');

/** 名册外的豁免：颗数由尺数，理由必须**当场验形状**，⛔ 只写一句"我记得它是有意的"。 */
const EXEMPT: Record<string, string> = {
  'qc-gate': '纯复现／读数档：全档⛔ 打印 PASS/FAIL 判定，`finally` 里恒 `process.exit(0)`＝没下落也退 0——正是 run-all 档头那句"混进来只会污染汇总"',
  'r116-compile-flow-gate': '档头逐字写明「不进 run-all GATES」：默认编译流（旧流 techmap 门阵）下自动 SKIP 退出，8 项判据只在 EXPERIMENTAL_FLOW 改 true 后有效',
  'r332-real-ipc-gate': '真机活闸（R332／#193 ③真机收）：要真 app（tauri dev）＋真 WebView2＋CDP 口起在跑批外面——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r333-real-rollback-gate': '真机活闸（R333／#191 ①真机收）：要真 app（tauri dev）＋真 WebView2＋CDP 口起在跑批外面——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r335-real-diagnostics-gate': '真机活闸（R335／#141 真机收）：要真 app（tauri dev）＋真 WebView2＋CDP 口起在跑批外面——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r336-real-open-project-gate': '真机活闸（R336／#142 真机收）：要真 app（tauri dev）＋真 WebView2＋CDP 口＋真原生选目录框（Win32/UIA 驱动）起在跑批外面——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r337-real-startup-root-gate': '真机活闸（R337／#157 真机收）：自含起真 exe＋真 WebView2＋CDP 口＋真 last-project.json＋真原生选目录框（三种起法各起一次）——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r338-real-pipe-frame-gate': '真机活闸（R338／#173 真机收）：自含起真 exe＋真 WebView2＋CDP 口＋真命名管（\\\\.\\pipe\\ 里 vv-mcp-* 慢写跨块中文长正文）——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r339-real-extshell-config-gate': '真机活闸（R339／#158 真机收）：自含起真 VS Code（vv-studio 品牌 exe，⛔ tauri）＋真扩展宿主＋CDP 口（stderr 解析随机口）＋webview 外壳执行上下文直驱——run-all 无真窗可连；档头逐字写明「不进 run-all GATES」',
  'r420-reveal-real-machine-gate': '真机活闸（R420／MAP#10 尾巴）：会在这台机器上真开 tauri 窗＋两扇 explorer 窗（Shell COM 枚举 HWND/LocationURL/SelectedItems 点验 reveal 两扇 OS 窗）——headless/CI 形⛔ 跑；档头逐字写明「⛔ 不进 run-all 名册」',
  'r423-real-oc-agent-gate': '真机活闸（Agent 地基线·批①）：要真 app（tauri dev）＋真 WebView2＋CDP 口＋真 sidecar＋真 zen 模型端点——run-all 无真窗可连且跑批⛔ 真打模型；档头逐字写明「不进 run-all GATES」',
  'r426-real-checkpoint-gate': '真机活闸（Agent 地基线·批②第二块）：真 Tauri 壳里 checkpoint 三档回滚端到端——要真 exe＋真 WebView2＋CDP 口＋真 sidecar＋真模型＋真 git 影子；档头逐字写明「不进 run-all GATES」',
  'r428-real-resume-gate': '真机活闸（Agent 地基线·批②第三块）：杀 App 重开的会话恢复——真 exe×2 起＋同一 WebView2 档案（localStorage 命根）＋CDP 口＋真 sidecar resume＋真模型口令往返；档头逐字写明「不进 run-all GATES」',
  'p57-term-real-gate': '真机活闸（P5-7 集成终端·真窗生死证：8 会话并发不串＋~7.5MB 大输出背压＋杀 cmd/杀 exe/关窗三路径零残留）：真开 tauri 窗＋真 ConPTY＋真 cmd 群＋真 taskkill——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p57-term-ui-gate': '真机活闸（P5-7 集成终端·**前端面板**验收——渲染 CJK/复制粘贴/resize〔pty mode con 地气对表〕/多会话挂接回放/长输出滚动五条真窗读数）：真开 tauri 窗＋真 ConPTY＋CDP 直驱 xterm（__vvTermProbe 闸约探针）——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p76-crash-recovery-gate': '真机活闸（B76 崩溃恢复·真杀进程证：真窗敲脏编辑→日记记账→taskkill /F 暴毙→重起恢复框→恢复未保存版〔磁盘未动〕→存盘摘账→WM_CLOSE 正常关→无恢复框）：真 exe×3 起＋同一 WebView2 档案（localStorage 命根）＋CDP 口＋真 taskkill——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p79-perf-real-gate': '真机活闸（B79 大文件与大工程性能·真机读数：10000 行 big.v 打开/滚动/输入延迟/内存＋1000 文件工程树首屏/滚动/全局搜索/切换文件——峰值与分布，⛔ 阈值断言）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p84-find-real-gate': '真机活闸（4-④ 编辑器内查找替换·真机逐项：普通计数/跨折叠计数与折叠区替换全部/正则组回写/大小写/全词/大文件文末独苗落行/Esc 收部件回焦点——真 Ctrl+F/Ctrl+H/真折叠）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p85-perf2-real-gate': '真机活闸（性能② 大文件与千文件工程·峰值卡顿读数：10000 行 big.v 查找 9400 计数/全折耗时/折后滚轮＋1000 文件工程懒加载树根首屏/目录连开 p50/p95/max——峰值与分布，⛔ 阈值断言）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p86-search-perf-gate': '真机活闸（性能②补 千文件工程**搜索**·峰值卡顿读数：大命中面 FILE_CAP=200 咬帽的开枪→summary／200 组无虚拟化渲染／截断话术诚实亮／大清单分组折叠交互＋精确面对照——两段分账，⛔ 阈值断言）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p87-ime-real-gate': '真机活闸（中文输入与高分屏：编辑器/查找框/命令面板三处真 IME 组字→commit 上屏〔CDP imeSetComposition＋insertText——拼音零残留〕＋dpr=2/1.5 两档〔无水平溢出/关键 chrome 在窗内/codicon 矢量字体/minimap 不欠采样〕）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p88-typing-perf-gate': '真机活闸（打字延迟·万行 Verilog：文中连续击键/删除 ×N 每击计时＋3000 行大段**真粘贴链**〔clipboard.writeText＋Ctrl+V——B79 接管链〕＋跳行状态栏行号判据＋IME 组字拍延迟——p50/p95/max/首击，⛔ 阈值断言）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p89-theme-zoom-gate': '真机活闸（主题与缩放组合：深色+150% 真 computed style 对比度〔状态栏/tab/侧栏行/编辑器正文 fg-bg ≥4.5〕＋布局健全〔⛔ 横向溢出/状态栏在视口内〕＋minimap 背储清晰度〔重栅化跟上否〕＋hcDark 抽查＋dark→light→dark 切换链；缩放走壳自己的 localStorage 写档＋reload 通道〔B20 挂载臂真跑〕）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p90-mid-dpi-gate': '真机活闸（多显示器与 DPI 迁移：会话**中途** CDP Emulation.setDeviceMetricsOverride 改 deviceScaleFactor〔与拖到另一块不同缩放的屏同一颗信号源〕——minimap 背储重栅化双向跟上〔1→2→1〕＋Monaco 文本 DOM 矢量在＋布局两拍健全〔⛔ 横向溢出/状态栏在视口内〕＋波形 canvas 背储自愈〔poll 重绘〕）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p91-settings-gate': '真机活闸（设置页逐项真点：Ctrl+, 开页＋搜索模糊过滤/零命中/清空回表＋gridSize 错值回草稿/超界本地拦〔⛔ RPC 拒单噪声〕/合法真提交＋恢复默认回 def＋盘上 settings.json 持久链＋editor.minimap 勾勾即时生效不 reload＋fontSize 直播＋两级 Esc 出口〔开着设置面真点「文件」：第一颗 Esc 只收下拉・第二颗才收设置页〕）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p92-compile-worker-gate': '真机活闸（编译 worker 化·真取消与主线程可交互：小工程出图→60 级大锥编译中 ticker 采样主线程 maxGap<1500ms〔yosys 不占主线程〕＋日志逐行流→CDP 真点取消钮＝compiling 2s 内速灭＋「已取消编译……没有半份产物」诚实句上屏＋状态干净〔换 src 重挂场景无图 ⛔ 错挂 problems〕＋重编跑完出图＋同 src 重编中途再取消＝旧图照留）：真 exe＋真 WebView2＋CDP 口＋幂等清建测试工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p93-quickopen-real-gate': '真机活闸（P93 文件快开·真点击回归：Ctrl+P／过滤／ArrowDown／Esc／空脸／Enter 开文件／:行号／@符号／#工程符号／>命令；源码格 cleanup→register 后 :行号与 @符号仍认当前文件）：自含真 exe＋真 WebView2＋CDP 口＋幂等清建 quickopen-proj——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p95-doc-empty-real-gate': '真机活闸（P95 文档空态·真点击回归：欢迎页新建空文档→首用引导可见→「知道了」只收引导→命令面板再建空文档→引导重现→部件库真点 And→器件 +1 且引导自动隐）：自含真 exe＋真 WebView2＋CDP 口＋幂等清建 doc-empty-proj——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p96-ai-sandbox-roundtrip-real-gate': '真机活闸（P96 AI→沙盒往返·真点击回归：欢迎页 .v 卡→Yosys 编译→产品「复制到沙盒」→沙盒文档树真点 .djs→部件库真点 And→Ctrl+R 旋转→显式 DRC 真点运行取证→命令面板审计绑定→暂停/IO 真拨/单步→波形运行与冻结；mock 后端，所有写只经产品 UI/快捷键）：自含真 exe＋真 WebView2＋CDP 口＋幂等清建临时工程——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'p97-mcp-permissions-real-gate': '真机活闸（P97 MCP 权限·真模型审批回路：opencode「默认」权限下 fs.writeTextFile canary 走 MCP 桥审批浮卡→仅这次/本会话/拒绝三档结算；真 opencode 二进制＋真模型，⛔ 注入 fake host）：自含真 exe＋真 WebView2＋CDP 口＋真 sidecar——headless/CI 形⛔ 跑且跑批⛔ 真打模型；档头逐字写明「不进 run-all GATES」',
  'p101-ai-closure-real-gate': '真机活闸（P101 AI 头号闭环·真实模型驱动逐段取证：`编译成图 → 复制到沙盒 → 二次编辑 → graph.drc → sim.setInputs/step/readWave → 结果回 AI 对话`；真 exe＋真 opencode＋真模型＋真鼠标键盘，run 步骤带真点审批浮卡与独立 CDP 连接收割环，另有 provider 替身臂只作结构证明 ⛔ 冒充真实模型）：⛔ 跑批⛔ 真打模型（花钱且依赖供应商网关在不在），档头逐字写明「不进 run-all GATES」',
  'p110-doc-read-failure-real-gate': '真机活闸（R621·#110 文档读盘失败桌面腿：坏 UTF-8/缺席档⛔ 折成合法空图——docReadFailed 显式回执上屏＋假宿主演失败态＋DocApp 有人接；自含起屏幂等，跑批由人工/专项触发）',
  'r-ux-faces-live-gate': '真机活闸（R558 扫台三面真机起屏点验：真 Ctrl+, 开壳→真点键盘快捷键分类钮上屏＋判据读数／真右键统一树行弹 [data-context-menu]＋判据读数／真点 AI 坞钮一次＝状态翻面往返＋开态判据读数＋截图落 .tmpbuild/shots/live-*.png）：真 exe＋真 WebView2＋CDP 口＋幂等清建 uxfaces-proj——headless/CI 形⛔ 跑；档头逐字写明「不进 run-all GATES」',
  'r629-family-matrix-gate': '真机活闸（R629 部件家族矩阵·⛔ 模型离线闸：vite dev(1629)＋Edge headless 页内直调 verilog.ts::compileVerilog 七判据〔门族/Mux/Dff/总线/算术/Eq/层级封装 subcircuits〕＝AI 幕断言词表的母本——要 vite dev＋Edge CDP 起在跑批外面；run-all 无此环境；档头逐字写明「不进 run-all GATES」',
};

describe('R292·跑批名册差集（-gate 形状的活闸要么在册、要么点名豁免）', () => {
  it('①射程非空：盘上确有 `-gate` 形状的档，且名册也确有颗数（一把尺量到 0 颗＝它聋了）', () => {
    expect(gateFiles.length, '盘上 -gate 档颗数').toBeGreaterThanOrEqual(40);
    expect(roster.size, 'run-all 的 GATES 名册颗数').toBeGreaterThanOrEqual(70);
  });

  it('②差集里每颗都被点名豁免（新添一颗 -gate 档而⛔ 进名册⛔ 豁免＝这一格当场红）', () => {
    const off = gateFiles.filter((f) => !roster.has(f));
    const unexplained = off.filter((f) => !EXEMPT[f]);
    expect(unexplained, `这几颗有判定的形状⛔ 在名册、也⛔ 被点名豁免：${unexplained.join(' / ')}`).toEqual([]);
  });

  it('③豁免那颗档真长成它被豁免的理由（⛔ 拿豁免当"改个名字就合法"的入口）', () => {
    const qc = read('qc-gate');
    expect(qc, '复现档一旦开始打印 PASS/FAIL 就该进名册、⛔ 再挂豁免').not.toMatch(/\bPASS\b|\bFAIL\b/);
    expect(qc, '恒退 0＝没有判定可言').toMatch(/process\.exit\(0\)/);
    const r116 = read('r116-compile-flow-gate');
    expect(r116, 'SKIP 档那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    const r332 = read('r332-real-ipc-gate');
    expect(r332, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r332, '豁免理由说它要真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r333 = read('r333-real-rollback-gate');
    expect(r333, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r333, '豁免理由说它要真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r335 = read('r335-real-diagnostics-gate');
    expect(r335, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r335, '豁免理由说它要真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r336 = read('r336-real-open-project-gate');
    expect(r336, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r336, '豁免理由说它要真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r337 = read('r337-real-startup-root-gate');
    expect(r337, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r337, '豁免理由说它要真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r338 = read('r338-real-pipe-frame-gate');
    expect(r338, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r338, '豁免理由说它走真命名管＝档里得真见那条管').toMatch(/\\\\\.\\pipe\\/);
    const r339 = read('r339-real-extshell-config-gate');
    expect(r339, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r339, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r420 = read('r420-reveal-real-machine-gate');
    // ⚠ r420 档头用的是「不进 run-all 名册」措辞（r332-r339 那批写的是「不进 run-all GATES」）——
    // 形状验按它自己的原话钉；豁免登记时该档尚未入库（他人在途工件），若被弃/改名，④会当场红（死条目尺，设计如此）。
    expect(r420, '真机活闸那句"不进 run-all 名册"是它豁免的凭据').toContain('不进 run-all 名册');
    expect(r420, '豁免理由说它真开 OS 窗＝档里得真见 Shell COM 枚举那手').toMatch(/Shell\.Application/);
    expect(r420, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    const r423 = read('r423-real-oc-agent-gate');
    expect(r423, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r423, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(r423, '豁免理由说它走真 sidecar＋真模型＝档里得真见 opencode 二进制前置读数').toMatch(/opencode-ai/);
    const r426 = read('r426-real-checkpoint-gate');
    expect(r426, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r426, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(r426, '豁免理由说它走真 sidecar＋真 git 影子＝档里得真见 opencode 二进制前置读数').toMatch(/opencode-ai/);
    const r428 = read('r428-real-resume-gate');
    expect(r428, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(r428, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(r428, '豁免理由说它走真 sidecar＋真模型＝档里得真见 opencode 二进制前置读数').toMatch(/opencode-ai/);
    const p57 = read('p57-term-real-gate');
    expect(p57, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p57, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p57, '豁免理由说它真起 ConPTY 终端＝档里得真见 termControl 臂').toContain('termControl');
    const p57ui = read('p57-term-ui-gate');
    expect(p57ui, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p57ui, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p57ui, '豁免理由说它直驱前端 xterm 面板＝档里得真见闸约探针').toContain('__vvTermProbe');
    const p76 = read('p76-crash-recovery-gate');
    expect(p76, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p76, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p76, '豁免理由说它真杀进程＝档里得真见 taskkill').toMatch(/taskkill/);
    expect(p76, '豁免理由说它验崩溃日记＝档里得真见 localStorage 日记键').toContain('vvh.crash.journal.');
    const p79 = read('p79-perf-real-gate');
    expect(p79, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p79, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p79, '豁免理由说它造 10000 行大文件＝档里得真见 big.v 种子').toContain('big.v');
    const p84 = read('p84-find-real-gate');
    expect(p84, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p84, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p84, '豁免理由说它真折叠真替换＝档里得真见折叠区判定与替换全部键').toContain('折叠后渲染行数塌到');
    expect(p84, '替换全部走 Ctrl+Alt+Enter（modifiers 3＝B80 钉死的 Ctrl2+Alt1，⛔ 6 那课）').toContain("'Enter', 'Enter', 13, 3");
    expect(p84, '豁免理由说它造 10000 行大文件＝档里得真见 big.v 种子').toContain('big.v');
    const p85 = read('p85-perf2-real-gate');
    expect(p85, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p85, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p85, '豁免理由说它量折叠与千文件连开＝档里得真见全折键与连开环').toContain('Digit0');
    expect(p85, '豁免理由说它造 10000 行大文件＝档里得真见 big.v 种子').toContain('big.v');
    const p86 = read('p86-search-perf-gate');
    expect(p86, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p86, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p86, '豁免理由说它量大命中面文件帽＝档里得真见 FILE_CAP 锚与 200 组判据').toContain('FILE_CAP=200');
    expect(p86, '豁免理由说它验截断话术＝档里得真见 truncated 锚').toContain('data-workbench-search-truncated');
    expect(p86, '豁免理由说它造千文件工程＝档里得真见 perf2-proj 种子').toContain('perf2-proj');
    const p87 = read('p87-ime-real-gate');
    expect(p87, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p87, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p87, '豁免理由说它走真 IME 管线＝档里得真见组字与 commit 两发').toContain('Input.imeSetComposition');
    expect(p87, '豁免理由说它量高分屏＝档里得真见 dpr 覆盖').toContain('Emulation.setDeviceMetricsOverride');
    expect(p87, '豁免理由说它造中文种子工程＝档里得真见 ime-proj 与中文注释').toContain('ime-proj');
    const p88 = read('p88-typing-perf-gate');
    expect(p88, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p88, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p88, '豁免理由说它走真粘贴链＝档里得真见 writeText＋Ctrl+V').toContain('navigator.clipboard.writeText');
    expect(p88, '豁免理由说它量跳行＝档里得真见状态栏行号判据').toContain('data-workbench-status-cursor');
    expect(p88, '豁免理由说它造万行工程＝档里得真见 typing-proj 种子').toContain('typing-proj');
    const p89 = read('p89-theme-zoom-gate');
    expect(p89, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p89, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p89, '豁免理由说它走壳自己的缩放通道＝档里得真见 B20 档键与 reload 回放').toContain("localStorage.setItem('vvh.wb.windowZoom'");
    expect(p89, '豁免理由说它量对比度＝档里得真见 WCAG 相对亮度公式').toContain('0.2126');
    expect(p89, '豁免理由说它量 minimap 背储清晰度＝档里得真见 minimap canvas 背储判据').toContain('.minimap canvas');
    expect(p89, '豁免理由说它造主题工程＝档里得真见 theme-proj 种子').toContain('theme-proj');
    const p90 = read('p90-mid-dpi-gate');
    expect(p90, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p90, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p90, '豁免理由说它会话中途改 dpr＝档里得真见 Emulation 覆盖').toContain('Emulation.setDeviceMetricsOverride');
    expect(p90, '豁免理由说它量 minimap 重栅化＝档里得真见 minimap canvas 背储判据').toContain('.minimap canvas');
    expect(p90, '豁免理由说它造 DPI 工程＝档里得真见 dpi-proj 种子').toContain('dpi-proj');
    const p91 = read('p91-settings-gate');
    expect(p91, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p91, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p91, '豁免理由说它真点设置页＝档里得真见 settings-panel 锚与 Ctrl+, 链').toContain('settings-panel');
    expect(p91, '豁免理由说它验恢复默认＝档里得真见恢复钮锚').toContain('set-reset-sandbox.gridSize');
    expect(p91, '豁免理由说它造设置工程＝档里得真见 settings-proj 种子').toContain('settings-proj');
    const p92 = read('p92-compile-worker-gate');
    expect(p92, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p92, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p92, '豁免理由说它量主线程可交互＝档里得真见 ticker 采样与 maxGap 判据').toContain('__vvWorkerTick');
    expect(p92, '豁免理由说它真点取消＝档里得真见取消钮锚').toContain('data-workbench-compile-abandon');
    expect(p92, '豁免理由说它造大锥工程＝档里得真见 worker-proj 种子').toContain('worker-proj');
    const p93 = read('p93-quickopen-real-gate');
    expect(p93, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p93, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p93, '豁免理由说它复用真点主人＝档里得真见 _liveUi').toContain("require('./_liveUi.cjs')");
    expect(p93, '豁免理由说它验开文件后的 :行号＝档里得真见状态栏光标判据').toContain('data-workbench-status-cursor');
    expect(p93, '豁免理由说它验 @符号＝档里得真见 goto-symbol 落锤').toContain('goto-symbol:1:uart_tx');
    expect(p93, '豁免理由说它造快开工程＝档里得真见 quickopen-proj 种子').toContain('quickopen-proj');
    expect(p93, '豁免理由说它收尾杀自己的窗＝档里得真见 taskkill').toMatch(/taskkill/);
    const p95 = read('p95-doc-empty-real-gate');
    expect(p95, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p95, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p95, '豁免理由说它复用真点主人＝档里得真见 _liveUi').toContain("require('./_liveUi.cjs')");
    expect(p95, '豁免理由说它验空态引导＝档里得真见引导锚与 dismiss 锚').toContain('data-sb-doc-empty-guide');
    expect(p95, '豁免理由说它验首颗落地＝档里得真见 And 部件与模型颗数判据').toContain('data-gate="And"');
    expect(p95, '豁免理由说它造空态工程＝档里得真见 doc-empty-proj 种子').toContain('doc-empty-proj');
    expect(p95, '豁免理由说它收尾杀自己的窗＝档里得真见 taskkill').toMatch(/taskkill/);
    const p96 = read('p96-ai-sandbox-roundtrip-real-gate');
    expect(p96, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p96, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p96, '豁免理由说它复用真点主人＝档里得真见 _liveUi').toContain("require('./_liveUi.cjs')");
    expect(p96, '豁免理由说它真编译真落沙盒＝档里得真见往返工程种子').toContain('p96_roundtrip');
    expect(p96, '豁免理由说它收尾杀自己的窗＝档里得真见 taskkill').toMatch(/taskkill/);
    const p97 = read('p97-mcp-permissions-real-gate');
    expect(p97, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(p97, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(p97, '豁免理由说它复用真点主人＝档里得真见 _liveUi').toContain("require('./_liveUi.cjs')");
    expect(p97, '豁免理由说它走真 sidecar＋真模型＝档里得真见 opencode 二进制').toMatch(/opencode-ai/);
    expect(p97, '豁免理由说它收尾杀自己的窗＝档里得真见 taskkill').toMatch(/taskkill/);
    const uxLive = read('r-ux-faces-live-gate');
    expect(uxLive, '真机活闸那句"不进 run-all GATES"是它豁免的凭据').toContain('不进 run-all GATES');
    expect(uxLive, '豁免理由说它走真 CDP 口＝档里得真见那口').toMatch(/--remote-debugging-port/);
    expect(uxLive, '豁免理由说它真点快捷键分类钮＝档里得真见 cat 锚').toContain('data-workbench-settings-cat="keybindings"');
    expect(uxLive, '豁免理由说它真右键弹菜单＝档里得真见 [data-context-menu] 判据').toContain('data-context-menu');
    expect(uxLive, '豁免理由说它 AI 坞真点往返＝档里得真见 toggle-aux 锚').toContain('data-workbench-toggle-aux');
    expect(uxLive, '豁免理由说它收尾杀自己的窗＝档里得真见 taskkill').toMatch(/taskkill/);
    expect(uxLive, '豁免理由说它幂等清建 uxfaces-proj＝档里得真见那颗种子').toContain('uxfaces-proj');
  });

  it('④豁免名单里⛔ 有死条目（那颗档被删了／改名进了名册，豁免要一起摘）', () => {
    const dead = Object.keys(EXEMPT).filter((n) => !gateFiles.includes(n) || roster.has(n));
    expect(dead, `这些豁免对象已经不成立：${dead.join(' / ')}`).toEqual([]);
  });

  it('⑤名册颗数与门面那句"现读 N 格"同值（两处只改一处必红＝#866 那一族）', () => {
    const claims = JSON.parse(readFileSync('shared/selfClaims.json', 'utf8'));
    const flat = JSON.stringify(claims);
    const gateClaim = (claims.claims || flat.match(/gateRoster[\s\S]*?\}/)?.[0] || '');
    const quoted = JSON.stringify(gateClaim).match(/名册现读 (\d+) 格/);
    expect(quoted, 'selfClaims 里那颗 gateRoster 陈述不见了＝改名要同批动这把尺').not.toBeNull();
    expect(Number(quoted![1]), '门面那句数 ⇄ run-all 名册颗数').toBe(roster.size);
    const readme = readFileSync('README.md', 'utf8');
    const rn = readme.match(/名册现读 (\d+) 格/);
    expect(rn, 'README 那句"名册现读 N 格"是门面，掉字要响').not.toBeNull();
    expect(Number(rn![1]), 'README ⇄ 名册颗数').toBe(roster.size);
  });
});
