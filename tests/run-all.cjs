// 全量闸门跑批：顺序跑维护中的 verify/probe 脚本，每格留完整原始输出 + 三态判定。
//
// 判定三态（照台架纪律：跳过≠通过，没计数≠咬住）：
//   RED      —— 有 FAIL 断言行、或 FATAL、或进程非 0 退出、或超时
//   GREEN    —— 至少一条 PASS 行，且上面一条都没中
//   NOVERDICT—— 一条 PASS 都没打（脚本自己没断言、或断言全被跳过）。这种格子
//              不许读成"绿"，汇总里单列。
//   ENVRED   —— 只在"机器自己撑不住"的签名上出现（浏览器起不来 / 资源耗尽 / vite 没起来 /
//              进程被系统 abort）。它**既不是通过也不是产品缺陷**，单列一格，收口时必须重跑。
//              ⚠ 故意不含 TimeoutError：那是老闸门锚点过期的样子，属于要修的 RED。
const { spawnSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const UI = require('./_ui.cjs');
const { classifyRun, judgeCellDelta, rosterVerdict } = require('./_gateVerdict.cjs');   // R216／#108：判定那一份主人（单测直接钉它，⛔ 开真浏览器）
const ROOT = path.resolve(__dirname, '..');
// R223／#108 后半：「应跑几格」⛔ 由源码推（现读＝78 颗有读数的闸里只有 **18** 颗"源码格号集合 == 真跑格数"，
// 静态推法必然造假红）。改成**由真跑产生**的基线：首跑默默记下，往后少跑＝`SUSPECT`。
// ⚠ 基线只会新增/上调，⛔ 自动下调——下调要人改 `tests/_cellsBaseline.json` 并写理由（那正是"格数掉了"该被看见的时刻）。
const BASEFILE = path.join(ROOT, 'tests', '_cellsBaseline.json');
const base = (() => { try { return JSON.parse(fs.readFileSync(BASEFILE, 'utf8')); } catch { return {}; } })();
const nextBase = { ...base };
const LOGDIR = path.join(ROOT, '.tmpbuild', 'gates');
const ROSTER_FILE = path.join(ROOT, '.tmpbuild', 'gates', 'roster.json');   // R248／#108：名册哨兵（每格落定就更新计数）。
// 跑批被 SIGKILL/OOM 中途带走时 finally 也来不及跑——这份文件停在"ran=上次心跳"的状态，
// 下一个人只需看 `done` 旗是不是 false 就知道上一跑欠了几格（汇总行没打出来＝显然断了，是另一种响）。
function writeRoster(patch) {
  const cur = (() => { try { return JSON.parse(fs.readFileSync(ROSTER_FILE, 'utf8')); } catch { return { scheduled: 0, ran: 0, done: false }; } })();
  fs.writeFileSync(ROSTER_FILE, JSON.stringify({ ...cur, ...patch }, null, 1) + String.fromCharCode(10), 'utf8');
}
const ENV_RE = /ERR_INSUFFICIENT_RESOURCES|browser has been closed|browserType\.launch|服务没起来|服务未起来|OutOfMemoryException|ECONNREFUSED|ERR_CONNECTION_REFUSED|3221226505|0xC0000409|page\.goto: Timeout/i;

/** 每颗闸门自己 spawn 的 vite 是 `npx` 的孙进程，gate 里 server.kill() 只杀了 shell 包装 ⇒ 服务器会漏。
 *  跑完一格就按它自己的端口把监听者收掉，否则 30 格跑下来机器先进 OOM，后面的 RED 全是环境红。
 *  实现的唯一主人在 tests/_ui.cjs（单跑的闸门也用同一份兜底）。
 *  ⚠ ENV_RE 里的 `page.goto: Timeout` 只认**导航**超时——browser 起来之前有 fetch 就绪断言，
 *  超时＝机器慢而不是断言失败；⛔ 不许放宽成任何 Timeout（locator 断言超时是真失败，必须保持 RED）。 */
function gatePort(file) {
  try { const m = /PORT\s*=\s*(\d{4})/.exec(fs.readFileSync(file, 'utf8')); return m ? m[1] : null; } catch { return null; }
}
const reap = (port) => UI.reapViteByPort(port);

// 清单来源：tests/ 里**会打 PASS/FAIL 断言**的脚本（从生产文件 grep 出断言标记后人工核对）。
// 纯读数探针（r41/r43/r47/r48sweep/r49b/r50b/r51/r52…）不在跑批里 —— 它们没有判定，
// 混进来只会污染汇总（r47 曾以 NOVERDICT 白占一格，现移出）。
const GATES = ['r7-p1a-wire', 'r11-sim-control', 'r12-export', 'r13-custom-gate', 'r14-coords', 'r17-verify',
  'r18-verify', 'r19-verify', 'r20-verify', 'r21-verify', 'r22-verify', 'r23-verify', 'r24-verify', 'r25-verify',
  'r26-verify', 'r27-verify', 'r30-verify', 'r31-verify', 'r32-verify', 'r33-verify', 'r34-verify', 'r35-verify',
  'r37-verify', 'r40-verify', 'r42-verify', 'r43e-verify', 'r44-verify', 'r46-menu-parity',
  'r48-verify', 'r49-parity', 'r50-ui-sim', 'r53-fsm-gate', 'r55-memports-gate', 'r56-conflict-gate',
  'r57-zoom-anchor-gate', 'r60-part-binding-gate', 'r61-dark-label-gate', 'r62-sandbox-speed-gate', 'r65-numbase-gate', 'r68-fanin-gate', 'r71-abort-port-gate', 'r76-sparse-mux-gate', 'r81-line-gate', 'r82-move-def-gate', 'r83-errorcopy-gate', 'r84-binding-gate', 'r85-posfidelity-gate', 'r87-esc-shape-gate', 'r90-single-owner-gate', 'r91-palette-coverage-gate', 'r92-routing-gate', 'r94-dff-polarity-gate', 'r95-signed-toggle-gate', 'r99-ui-unify-gate', 'r113-mirror-rotate-gate', 'r114-const-fold-gate', 'r115-sidebar-align-gate', 'r117-expr-gate', 'r118-multiout-gate', 'r119-bus-expr-gate', 'r120-concat-gate', 'r121-annotation-gate', 'r122-persist-gate', 'r123-cycle-gate', 'r135-svg-export-gate', 'r135-part-search-gate', 'r137-webview-csp-gate', 'r154-dochost-persist-gate', 'r164-desktop-compile-gate', // r150-bundle-gate 已退役（tests/retired/——钉已删 filesWebview，R377 有账）
  'r163c-desktop-approval-gate',
  'r195-status-dock-gate', 'r245-locale-instant-gate', 'selfaudit2-sandbox',
  // R369/R370（#202）：explorer 文件操作（右键四枪接 R368 四颗桌面 RPC＋复制路径）与源码写链
  //   （可编辑・脏标记 ● ・Ctrl+S 存盘・先存后编）两颗浏览器活闸。GATES +2 ⇒ 「名册现读 N 格」
  //   的两处门面（shared/selfClaims.json 的 gateRoster＋README）由主控随涨改（gateRosterGap ⑤ 钉三处同值）。
   'r369-explorer-ops-gate', 'r402-open-doc-gate', 'r401-live-window-gate', 'r370-edit-save-gate',
   // 体验轨卷五 U2/F11：绑定完整性三处出声活闸（树徽标/面板 bind 行/画布 hard 条＋写全语义 11 格）。
   'r-f11-bindwatch-gate',
   // 2026-11-23 点穿深巡：AI 面板配置腿活证闸（假宿主 agent 状态机补装后的首验——后端切换/模型/
   // 密钥/网关/回读/清除全链 headless 可证，10 臂・~35s 帽内）。
   'r-ai-config-gate',
   'r-ai-composer-gate',
   // 体验轨 U11/F12：快捷键作设置壳第九族活闸（22 格——活的那副分类栏长出那颗・表真占位・行面与搜索栏
   //   让位・齿轮预选落同一扇壳⛔ 另开窗・两栏⛔ 同屏）。
   'r-f12-keybindings-gate',
   // 体验轨卷九 U16：命令面板选中值活闸（键入后恰有一行选中・Enter 真落锤・空脸⛔ 抓假项・↓ 导航照旧・
   //   命令模与文件模同一颗 Dialog＝17 格）。
   'r-f13-palette-enter-gate',
  // R421／批次⑫-A：资源管理器拖拽活闸（拖移收口＝renamePath 落盘＋源行消失；真壳那半由
  //   tauri.conf dragDropEnabled:false 配置钉合证——workbenchChrome①/ideShell① 钉在 vitest）。
  'r421-explorer-drag-gate',
  // Agent 地基线·批①：opencode 审批浮卡链（op:agent approval 事件→同款浮卡→agent_oc_reply
  //   command；与 MCP 桥 op:approval 老通道并存不串线——第六格专钉）。
  //   ⚠ 本数组区注释里⛔ 出现右方括号：gates-count/gateRosterGap 的非贪婪正则吃第一个就截断
  //   （初版带 [6］＝r422 与之后 7 颗全没数到，现读 78 当场咬出；次版警告里自己又带——两连踩）。
  'r422-oc-agent-approval-gate',
  // Agent 地基线·批②第一块：逐块 diff 审阅（file_edit 事件→分块卡→丢弃这块/全部丢弃/
  //   全新文件 deletePath；现文不符拒动⛔ 盖新）。纯逻辑层由 vitest diffReview.test.ts 钉。
  'r424-diff-review-gate',
  // Agent 地基线·批②第二块：检查点三档回滚（名册照真念/仅代码 invoke/仅会话落定截枝/
  //   拒单与 revert 失败可读）。纯逻辑层由 vitest checkpointRewind.test.ts 钉；git 影子面归 cargo。
  'r425-checkpoint-gate',
  // Agent 地基线·批②块③：线程持久化三态——reload 灌回／存档根对不上诚实清空／仅会话截枝穿透到盘
  //   （剪掉的消息 reload 后⛔ 回魂）＋坏档当没有。纯逻辑层由 vitest threadStore.test.ts 钉，本闸量真窗 reload 链。
  'r427-thread-persist-gate',
  // Agent 地基线·批②块④：模型名册现读＋模型族错误出路钮（空起手⇒推送照序上屏＋补握落账/
  //   名册失败原句上屏/出路钮一键清回默认/非模型族⛔ 乱亮钮）。纯逻辑层由 vitest opencodeBridge.test.ts 钉。
  'r429-oc-models-gate',
  // Agent 地基线·批②块⑤：工作现场随行 prompt（开格发话⇒context 带 focus/tree＋焦点粘性活证/
  //   选区随行/开关关⇒context 整颗缺席/开关真双向）。纯逻辑层由 vitest agentContext＋opencodeBridge 钉。
  'r430-context-inject-gate',
  // Agent 地基线·批②块⑥：真中断（点 Cancel⇒agent_oc_abort 落账＋cancelled 徽章上屏＋再发得出）。
  'r431-oc-stop-abort-gate',
  // R432：「被 tracked 码引用却没入库」生产者雷静态闸（无浏览器，git ls-files × git grep 反查；
  //   两连撞（gates.rs approval_required／projectRootDomain）后的系统性收口）。豁免与判据见档头。
  'r432-untracked-producer-gate',
  // 批次 C1／R442·#207：searchInProject 验证腿活闸（「登记≠被跑过」那一族收口——假宿主臂补齐后
  //   点一次：那一发真到宿主边界＋回包有人读＋跳目录集/帽/键集替身被活咬）。10 格，无 skip 臂。
  'r442-search-desk-gate',
  // R292 现读补登两颗**有判定而⛔ 在跑批射程**的活闸：`r202`（#159 后半＝起手还原编译留档，8 判）・
  //   `r150`（bundle 完整性兜底＝真机吃的是 dist/extension.cjs 而⛔ src，反引号撕串那族事故 tsc/esbuild/vm 三闸集体失明）。
  // 同批另两颗**照旧⛔ 并**、各有依据：`qc-gate`＝纯复现档（全档⛔ 打印 PASS/FAIL・`finally` 里恒 `process.exit(0)`＝无判定，
  //   正是上面那句"混进来只会污染汇总"）；`r116-compile-flow-gate`＝**档头逐字写明**「不进 run-all GATES」，
  //   默认编译流下自动 SKIP（改 true 才手动跑）。这四颗的差集由 `tests/unit/gateRosterGap.test.ts` 钉住（⛔ 再靠人想起来）。
  'r202-compile-log-restore-gate',
  // R352：cargo build 警告数棘轮——R336 起 7 颗走 R348（Manager）＋R351（六颗）清零后，这颗数从此有闸
  //   （R171 曾把摘掉的 Manager 带回来＝没人盯的读数会回流）；增量热构建几秒，cargo 是本项目硬依赖。
  'r352-cargo-warnings-gate',
  // 体验轨 R557・扫台升在册（卷七「B 面自纠跑通」那道前置兑现）：三谓词诚实性臂 12 格＋全扫逐面开合格。
  //   R558 补面：五面→七面（＋键盘快捷键页/树右键）×两主题×三视口＝42 格・总 54 格；每格加 presence 闸
  //   （开不起来＝FACE_NOT_OPEN 红・⛔ 拿「面没开」冒充「面干净」）。判据的唯一主人＝tests/_sweepOracle.cjs
  //   （中心那一发按可点主人判・遮罩吃 chrome 与模态把整窗置灰两种机制都归 byDesign・其余才是 covered）。
  //   H 段是「⛔ 虚绿」那颗闸：全扫读数 0 只证明今天没红，⛔ 证明这把尺咬得动东西。
  //   ⚠ 整跑现读 159 秒（R558 认证跑）・四段名册同值见 docs/CHANGELOG.md R557/R558。
  'r-ux-sweep-gate',
  'qc-audit', 'qc-audit2', 'qc-paused', 'qc-preview', 'qc-realuser'];
const only = process.argv.slice(2);
const list = only.length ? only : GATES;
fs.mkdirSync(LOGDIR, { recursive: true });
const results = [];
writeRoster({ scheduled: list.length, ran: 0, done: false, startedAt: new Date().toISOString(), gates: list });
try {
for (const g of list) {
  const file = path.join(ROOT, 'tests', g + '.cjs');
  if (!fs.existsSync(file)) {
    results.push([g, 'NOVERDICT', '脚本不存在']);
    console.log(`## ${g}: NOVERDICT 脚本不存在`);
    continue;
  }
  const port = gatePort(file);
    // windowsHide（用户裁决：跑批禁弹控制台窗——每格一个窗会干扰用机且易误关杀进程）
    const r = spawnSync('node', [file], { cwd: ROOT, encoding: 'utf8', timeout: 900000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const reaped = reap(port);
  // 批次⑨教训（跑批⑧复跑实证）：上一闸的 Edge/vite 子进程回收与下一闸起服重叠 ⇒ 连续 `page.goto: Timeout`
  //   假红（r26-r34/r43e/r44 块内全红、单跑全绿）。格间固定静默 5s，把竞争压回单发水位。⛔ 删这行＝回到掷硬币。
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
  const out = (r.stdout || '') + '\n' + (r.stderr || '');
  fs.writeFileSync(path.join(LOGDIR, g + '.log'), out, 'utf8');
  const lines = out.split('\n');
  const assertionFails = lines.filter((l) => /^\s*FAIL\b/.test(l));
  const fatals = lines.filter((l) => /^\s*FATAL\b/.test(l));
  const envFatals = fatals.filter((l) => ENV_RE.test(l));
  const timedOut = r.error != null;
  const code = timedOut ? String(r.error.code || 'TIMEOUT') : String(r.status);
  // R216／#108 半颗：状态优先级收成 `tests/_gateVerdict.cjs` 那一份主人（⛔ 在这里再手写一套）。
  // ⚠ `envHit` 保持**旧口径**（超时／FATAL 带环境签名／非 0 且整段有签名），这颗只搬判据、⛔ 顺手改语义。
  const envHit = timedOut || envFatals.length > 0 || (r.status !== 0 && ENV_RE.test(out));
  const v = classifyRun({ lines, timedOut, exitCode: r.status == null ? 1 : r.status, envHit });
  // R223／#108 后半：格数棘轮（`pass+fail` 就是这一跑真出结论的格数；UNVERIFIED 另有一维，已在 suspect 里）
  const cells = v.pass + assertionFails.length;
  const cellVerdict = judgeCellDelta({ count: cells, baseline: typeof base[g] === 'number' ? base[g] : null });
  if (cellVerdict.verdict === 'DROP') v.suspect.push(`比基线少 ${-cellVerdict.delta} 格（${base[g]}→${cells}）`);
  if (cellVerdict.verdict === 'NEW' || cellVerdict.verdict === 'RISEN') nextBase[g] = cells;
  const status = (v.status === 'GREEN' && v.suspect.length > 0) ? 'SUSPECT' : v.status;
  results.push([g, status, `pass=${v.pass} fail=${assertionFails.length} fatal=${fatals.length} unver=${v.unver} 格=${cells}${typeof base[g] === 'number' ? '/' + base[g] : '/新记'} exit=${code}${v.suspect.length ? ' 可疑=' + v.suspect.join(' / ') : ''} 收掉遗留服务=${reaped}`]);
  console.log(`## ${g}: ${status} pass=${v.pass} fail=${assertionFails.length} unver=${v.unver} 格=${cells} exit=${code}`);
  writeRoster({ ran: results.length });                                        // R248／#108：心跳——下一格崩了，这份文件停在"ran=已落定格数"
  for (const l of [...assertionFails, ...fatals].slice(0, 6)) console.log('    ' + l.trim().slice(0, 220));
}
} finally {
// R223／#108 后半：格数基线只新增/上调（⛔ 自动下调），并把"这一跑动了哪几颗"说出口——静默改文件＝没人知道为什么变了
const raised = Object.keys(nextBase).filter((k) => nextBase[k] !== base[k]);
if (raised.length > 0) {
  fs.writeFileSync(BASEFILE, JSON.stringify(Object.fromEntries(Object.entries(nextBase).sort()), null, 1) + '\n', 'utf8');
  console.log(`\n⚙ 格数基线：新记/上调 ${raised.length} 颗 → tests/_cellsBaseline.json（只上调；要往下调必须人改这份文件并写理由）`);
}
const dropped = results.filter(([, , d]) => d.includes('比基线少'));
if (dropped.length > 0) console.log(`⚠ 比基线少格的闸 ${dropped.length} 颗（＝有格今天没跑，全部列在 SUSPECT 里）：${dropped.map(([g]) => g).join(', ')}`);

const count = (s) => results.filter((x) => x[1] === s).length;
console.log('\n===== 汇总 =====');
for (const [g, s, d] of results) console.log(`${g.padEnd(18)} ${s.padEnd(10)} ${d}`);
console.log(`\nRED=${count('RED')} ENVRED=${count('ENVRED')} GREEN=${count('GREEN')} NOVERDICT=${count('NOVERDICT')} SUSPECT=${count('SUSPECT')} 共 ${results.length} 格`);
console.log('⚠ ENVRED ＝ 机器撑不住导致这格今天没判成：不是通过，也不算产品缺陷，必须单独重跑。');
console.log('⚠ SUSPECT ＝ 同一跑里两份读数打架（闸门自己打的 banner 颗数 ↔ 逐行数到的颗数不相等），或有 UNVERIFIED 的格：');
console.log('            跳过⛔ 是通过（R216／#108），这一档⛔ 算绿，要么补判定、要么把那颗格三选一（改名册 #74 那笔账）。');
console.log(`原始输出在 ${LOGDIR}`);
// R248／#108：名册级判据——旧汇总行只数完成格，这里补排入名册的对账；欠跑＝这颗红。
{
  const rv = rosterVerdict({ scheduled: list.length, ran: results.length });
  writeRoster({ done: rv.ok, finishedAt: new Date().toISOString() });   // done 旗＝真跑齐才算完（崩进 finally 也没把欠账盖成 true）
  console.log(rv.line);
  if (!rv.ok) process.exitCode = 1;
}
}
