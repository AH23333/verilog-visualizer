// 编译域文件（`.v/.sv/.vh`）的编译查看（片 5-A3）：源码文件的主人是**原生文本编辑器**；画布是派生视图——
// 标题按钮/Ctrl+F5 → 依赖闭包（工作区扫描 + **绑定表权威覆盖**）→ 推给画布 Panel。
// 保存自动重编译：面板开着且保存的文件在闭包里 → 同一入口重算重推。
//
// R152 权威裁决（用户）：「绑定即权威」——**所有被例化的模块都必须显式绑定**，⛔ 同名自动兜底。
// `.verilogviz.json` 里录了 `<模块名>: <某.v/.djs>` 的，闭包照表取（解不到＝报错）；
// 没录的 ⇒ 直接报错（编译拦下，引导「写全配置」/「部件绑定」弹窗录制）。与沙盒画布同一条绑定真理。
import * as vscode from 'vscode';
import * as path from 'path';
import { projectRoot } from './dispatch';
import { bindingsForFile, completeFromHits, ensureDirMeta, pathRel } from './sandboxFiles';
import { sanitizeRel } from './projectStore';
import { parseVerilogInstances, parseVerilogModules } from './verilogParseLite';
import { t } from './i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { findVerilogUris, isVerilogPath, rootRel } from './verilogDomain';
import { buildClosure, closureSignature, type CompileJob } from '../../shared/compileClosure';
import type { BindingHit } from '../../shared/bindingsLayer';
import { hostState } from './hostState';   // X9：面板在场闸（panelOpen 唯一主人）

/**
 * 推给 webview 的编译单——形状正本在 `shared/compileClosure.ts`（引擎与两颗壳吃同一份）。
 * 这里 re-export 是为了让既有引用（`extension/src/**`、闸门注释里的"CompileJob 形状"）路径不变。
 */
export type { CompileJob } from '../../shared/compileClosure';

/** 画布 Panel 的打开/复用（extension.ts 注入，避免反向依赖） */
export type EnsurePanel = (context: vscode.ExtensionContext) => Promise<vscode.WebviewPanel> | vscode.WebviewPanel;

/** R160 批次四（sys.ctxSnapshot/getStatus，P10）：最近一次编译单的只读转述——⛔ 判断，只如实报。 */
export function lastJobInfo(): { entry: string; files: number; refs: number } | null {
  if (!lastJob) return null;
  return { entry: lastJob.entry.fsPath.replace(/\\/g, '/'), files: lastJob.closurePaths.size, refs: lastJob.refs.size };
}

async function readText(uri: vscode.Uri): Promise<string> {
  return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

/** 工作区全部**编译域**文件（.v/.sv/.vh）的 模块名→定义文件 索引（每次现扫；源码是用户正在编辑的东西，⛔ 缓存陈旧定义）。
 *  bindParts/materialize 的「自动同名」预览也吃它（一个主人一份扫描）。 */
export async function scanDefs(): Promise<Map<string, vscode.Uri>> {
  const map = new Map<string, vscode.Uri>();
  for (const uri of await findVerilogUris()) {
    try {
      for (const mod of parseVerilogModules(await readText(uri))) if (!map.has(mod)) map.set(mod, uri);
    } catch { /* 读不到的文件跳过 */ }
  }
  return map;
}

const toRel = (root: vscode.Uri, uri: vscode.Uri): string => rootRel(root, uri);   // 根相对名一颗主人

/**
 * 依赖闭包：**引擎在 `shared/compileClosure.ts`（两颗壳共用的一颗主人，R164）**，
 * 这里只接扩展宿主这一侧的四件事：fs 读正文、目录级绑定表、顶层名配置、i18n 字典。
 * ⚠ 语义（R152 绑定权威／R145 多层精控／R160 引用即记账）⛔ 在这里重写一遍——那份注释跟着引擎走。
 */
export async function closureOf(context: vscode.ExtensionContext, entry: vscode.Uri): Promise<CompileJob> {
  const root = projectRoot(context);
  const cfg0 = vscode.workspace.getConfiguration('verilogViz');
  return buildClosure(toRel(root, entry), {
    readText: async (rel) => readText(vscode.Uri.joinPath(root, ...rel.split('/'))),
    bindingsFor: async (ownerKey) => bindingsForFile(context, ownerKey),
    topModuleFromConfig: cfg0.get<string>('compile.topModule') || undefined,
    entryBase: path.basename(entry.fsPath),
    t,
  });
}

/** 编译入口专用：先保形补齐入口目录表，再把可自动同名的缺失绑定逐层补齐。纯 `closureOf` 仍保持只读。 */
async function closureForCompile(context: vscode.ExtensionContext, entry: vscode.Uri): Promise<CompileJob> {
  const root = projectRoot(context);
  let entryRel: string;
  try { entryRel = sanitizeRel(toRel(root, entry)); }
  catch { return closureOf(context, entry); }                 // 根外/非法实参 ⛔ 自动写盘，仍交严格闭包如实报错
  const dir = entryRel.includes('/') ? entryRel.slice(0, entryRel.lastIndexOf('/')) : '';
  await ensureDirMeta(context, dir);
  let job = await closureOf(context, entry);
  const hasMissing = (): boolean => !!job.bindingErrors?.some((e) => e.includes('[BINDING_MISSING]'));
  if (!hasMissing() || !vscode.workspace.isTrusted) return job;

  const defs = await scanDefs();
  // 每轮至少新增一条绑定；300 轮与现有实例枚举预算同尺，环/重复解析不会把编译泵挂死。
  for (let pass = 0; pass < 300 && hasMissing(); pass++) {
    const hits: BindingHit[] = [];
    for (const f of job.files) {
      for (const inst of new Set(parseVerilogInstances(f.content))) {
        if (inst === job.topModule) continue;
        const def = defs.get(inst);
        if (!def) continue;
        let file: string;
        try { file = sanitizeRel(pathRel(root, def)); }
        catch { continue; }
        if (file === entryRel) continue;                      // 与既有 materialize 同判：⛔ 把入口自己录成部件
        hits.push({ ctx: f.name, name: inst, file });
      }
    }
    if (!hits.length) break;
    const byHost = new Map<string, BindingHit[]>();
    for (const hit of hits) {
      const hostHits = byHost.get(hit.ctx) || [];
      hostHits.push(hit);
      byHost.set(hit.ctx, hostHits);
    }
    let written = 0;
    for (const [hostRel, hostHits] of byHost) {
      written += (await completeFromHits(context, hostRel, hostHits)).length;
    }
    if (!written) break;                                       // 已有用户绑定／坏记录 ⇒ 不覆写，余下错误照实上报
    job = await closureOf(context, entry);
  }
  return job;
}

/** 相邻两次同一错误集不重复弹窗（保存自动重编译的刷屏守卫） */
let lastErrSig = '';
function reportBindingErrors(job: CompileJob, quiet: boolean): void {
  const errs = job.bindingErrors || [];
  const sig = errs.join('|');
  if (!errs.length) { lastErrSig = ''; return; }
  if (quiet || sig === lastErrSig) return;
  lastErrSig = sig;
  void vscode.window.showErrorMessage(t('绑定记录解析失败：{first}{more}', { first: errs[0], more: errs.length > 1 ? t('（共 {count} 条）', { count: errs.length }) : '' }));
}

/** 面板开着时的"最近一次编译"——保存自动重编译的锚；也是 ready 握手的挂起单 */
let lastJob: { entry: vscode.Uri, closurePaths: Set<string>, refs: Set<string> } | undefined;

/* ============ X17（20 号档·2026-11-21）：指纹闸——「与上一张比对」的扩展半边 ============
 *  桌面壳 19 号档阳性件 closureSignature（主人＝shared/compileClosure，两壳共主）搬来这里吃：
 *  重算出的闭包与**已上屏那张**同指纹（同面板对象＋同内容）⇒ 跳过 postMessage——
 *  「2400 器件工程连按 Ctrl+S 三次」从三次全单重推（画布闪三遍）收成零次重推。
 *  ⚠ 只省**重推**不省重算：扩展侧判「有没有变」的唯一诚实办法就是把闭包再算一遍（桌面同法）。
 *  两个必须重推的例外（⛔ 让指纹闸吃出「改了没反应」）：
 *   · 换了面板对象（关了重开/重建）⇒ 新画布内存是空的——同指纹也推；
 *   · ready 握手（flushPendingCompile）⇒ webview 刚装载＝屏幕空——先清指纹再补推。 */
let lastPushedSig: string | null = null;
let lastPushedPanel: vscode.WebviewPanel | undefined;

/* ============ 编译泵（2026-11-08 深测续扫 T4：竞窗与风暴的真修） ============
 * 旧形三颗入口（compileAndShow／recompileOnSave／flushPendingCompile）各自
 * `await closureOf → postMessage`，零串行零合并——判据 tests/unit/compilePump.test.ts 三格：
 *   ① 竞窗：两发重编译重叠，先发后至把**旧单**盖在新单上（面板停在陈旧电路）；
 *   ② 风暴：watcher/保存连发 N 发 ⇒ N 份全价闭包重叠跑（2403 工程每发 121 读 ≈ 0.65s）；
 *   ③ 换入口：迟到的旧入口重编译盖回用户刚点的新入口。
 * 泵的语义：
 *   · 串行＝同一时刻最多一发在飞；推单序＝请求入队序（FIFO），**最后一发恒是最新请求**。
 *   · 合并＝同入口的**待发**旧单被新单顶替（在飞单不动——它抓的是改盘前的真实现场，
 *     顶替只发生在还没开跑的单上）。被顶单的调用方按「已被更新的单接续」结算（done），⛔ 永挂。
 *   · 异入口不合并且保持顺序（compileAndShow 换入口不会被旧入口的重编译盖回）。
 * 不变式（⛔ 打破）：closureOf 全臂自兜（读不到/坏表/坏 djs 全进 bindingErrors，引擎不抛——
 * 逐臂核过）；postMessage 对死面板＝resolve(false) ⛔ reject（VS Code API 口径）。
 * 仍可能 reject 的只剩 ensurePanel（宿主造板失败）——走 req.fail 回给 await 的调用方
 * （与今日 compileAndShow 的暴露面同形，⛔ 新增静默吞）。 */
type CompileRequest = {
  key: string;                      // entry.fsPath 小写（合并判据）
  entry: vscode.Uri;
  quiet: boolean;                   // reportBindingErrors 的安静档（flushPendingCompile=true）
  done: () => void;
  fail: (e: unknown) => void;
};
const pumpQueue: CompileRequest[] = [];
let pumpRunning = false;

function enqueueCompile(context: vscode.ExtensionContext, entry: vscode.Uri, quiet: boolean, ensurePanel: EnsurePanel): Promise<void> {
  const key = entry.fsPath.toLowerCase();
  for (let i = pumpQueue.length - 1; i >= 0; i--) {
    if (pumpQueue[i].key === key) pumpQueue.splice(i, 1)[0].done();   // 顶替：同入口待发旧单按「被接续」结算
  }
  return new Promise((resolve, reject) => {
    pumpQueue.push({ key, entry, quiet, done: resolve, fail: reject });
    void runCompilePump(context, ensurePanel);   // 不变式：runCompilePump 全臂自兜，⛔ reject（顶注）
  });
}

async function runCompilePump(context: vscode.ExtensionContext, ensurePanel: EnsurePanel): Promise<void> {
  if (pumpRunning) return;
  pumpRunning = true;
  try {
    while (pumpQueue.length) {
      const req = pumpQueue.shift()!;
      try {
        const job = await closureForCompile(context, req.entry);
        lastJob = { entry: req.entry, closurePaths: new Set(job.files.map((f) => f.name.toLowerCase())), refs: new Set(job.bindingRefs || []) };
        const panel = await ensurePanel(context);
        // X17：指纹闸——同面板＋同指纹（与已上屏那张全同）＝零重推（⛔ 惊动画布）。
        const sig = closureSignature(job);
        if (panel === lastPushedPanel && sig === lastPushedSig) { req.done(); continue; }
        lastPushedPanel = panel;
        lastPushedSig = sig;
        await panel.webview.postMessage({ vvh: 'push', op: 'compile', ...job });
        reportBindingErrors(job, req.quiet);
        req.done();
      } catch (e) {
        req.fail(e);   // 见顶注不变式：理论唯一产地＝ensurePanel 造板失败——回给 await 的调用方（同今日面）
      }
    }
  } finally {
    pumpRunning = false;
  }
}

/** 换工程清场（2026-11-07，P1-① 同族第四颗）：lastJob/lastTextUri 都是**旧根的路径**——同窗口换工程不换
 *  进程，旧工程的「最近编译单」元数据会在新工程的查询臂上屏（信息泄漏虽轻＝路径＋颗数，但零成本可清）。
 *  保存重编译链自净（新档不在旧闭包⇒不重算），compileAndShow 缺省吃活动编辑器（新窗口的）——都不受影响。
 *  泵同族清场（2026-11-08 T4）：待发单全是旧根入口——整队按「被换根接续」结算（done），⛔ 留在新根跑出
 *  一张「入口读不到」的误导空单。 */
export function resetCompilePanelForRootSwitch(): void {
  lastJob = undefined;
  lastTextUri = undefined;
  lastErrSig = '';
  lastPushedSig = null;        // X17：指纹随根清（新根第一张必推——⛔ 让旧根指纹把新根首单当"没变"吞了）
  lastPushedPanel = undefined;
  for (const req of pumpQueue.splice(0)) req.done();
}

/** R160（批1问题J）：webview/custom editor 激活时 activeTextEditor＝undefined（真宿主语义），
 *  命令面板跑「编译并查看电路」当场哑。记一颗"最后的文本编辑器 uri"作第三兜底。 */
let lastTextUri: vscode.Uri | undefined;
export function trackLastTextEditor(uri: vscode.Uri | undefined): void {
  if (uri && isVerilogPath(uri.fsPath)) lastTextUri = uri;
}
/** R160（审计错报案）：双域命令的目标解析链末级兜底（编译画布激活、⛔ 文本编辑器在场时）。 */
export function getLastTextUri(): vscode.Uri | undefined { return lastTextUri; }

/** R160（批1问题H）：外部改盘（agent/Write 工具直写 .v）不走编辑器保存事件 ⇒ 此前
 *  诊断永远挂旧账，须手动 Ctrl+F5。watcher 的 onDidChange 对闭包内 .v 补同一脚重编译。 */
export async function recompileOnExternalChange(context: vscode.ExtensionContext, uri: vscode.Uri, ensurePanel: EnsurePanel): Promise<void> {
  if (!isVerilogPath(uri.fsPath) && !uri.path.endsWith('.verilogviz.json')) return;
  await recompileOnSave(context, { uri } as vscode.TextDocument, ensurePanel);
}

/**
 * 画布就绪握手（编译 Panel 侧，与 doc ready 同族）：宿主在 html 赋值后立刻
 * postMessage 会被丢（webview 没装载完）——首编译因此"还没有电路"。webview 挂载完
 * 发 `{vvh:'push', op:'ready'}`，这里把挂起的编译单补推给它。
 * T4 起走编译泵（`() => panel` 薄包装＝补推的目标板就是发 ready 的那颗，⛔ 换板）；quiet=true
 * ＝compileAndShow 的同源重演，⛔ 二次弹。
 */
export async function flushPendingCompile(context: vscode.ExtensionContext, panel: vscode.WebviewPanel): Promise<void> {
  if (!lastJob) return;
  // X17：ready＝webview 刚装载（首推被丢的那张的补推）——画布内存是空的，同指纹也必须重推：
  // 先清指纹再入队（⛔ 指纹闸把这次补推当"没变"吞了＝屏幕空到下次保存）。
  lastPushedSig = null;
  lastPushedPanel = undefined;
  await enqueueCompile(context, lastJob.entry, true, () => Promise.resolve(panel));
}

/** compileAndShow：入口可来自命令参数（编辑器标题按钮/资源管理器右键）或当前活动编辑器 */
export async function compileAndShow(context: vscode.ExtensionContext, argUri: vscode.Uri | undefined, ensurePanel: EnsurePanel): Promise<void> {
  let uri = argUri ?? vscode.window.activeTextEditor?.document.uri ?? lastTextUri;
  if (!uri) {
    // 活动标签是文本但焦点不在编辑器（比如刚点过 Explorer）：退而取活动 Tab 的文本文档
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    if (tab?.input instanceof vscode.TabInputText) uri = tab.input.uri;
  }
  if (!uri || !isVerilogPath(uri.fsPath)) {
    // X8 结案（片 C2）：这道门从前写死 `/\.(v|sv)$/`，`.vh` 右键"编译查看"被当场挡回＝挂账的根因。
    void vscode.window.showInformationMessage(t('先打开一个 Verilog 源码文件（.v/.sv/.vh），再编译查看电路。'));
    return;
  }
  // 多根诚实（2026-11-08 深测续扫）：只服务第一颗文件夹（projectRootDomain 在册取舍）。根外入口
  // 放行进闭包＝readText 全灭、报「ENTRY_UNREADABLE 可能刚被改名或删掉」——文件明明在第二颗根里，
  // 把多根说成坏档＝误导。如实说人话（⛔ 推编译单——空单子＝装编译了）。
  // ⚠ 闸只挂在**真·多根**（≥2 颗文件夹）：无文件夹（根退回 globalStorage 旧家）与单文件夹的根外
  //   fsPath 照旧走闭包（老形状——面板照开、闭包照实报，⛔ 借这颗闸改写两种在册行为）。
  const folders = vscode.workspace.workspaceFolders;
  if (folders && folders.length > 1 && path.isAbsolute(rootRel(folders[0].uri, uri))) {
    void vscode.window.showInformationMessage(t('多根工作区：本扩展只服务第一颗文件夹「{root}」——这颗文件在另一颗文件夹里（在那一颗单开窗口，或调整文件夹顺序）。', { root: folders[0].uri.fsPath.replace(/\\/g, '/') }));
    return;
  }
  // T4 起走编译泵：与重编译同一条串行通道——换入口的 compileAndShow 不会被在飞的旧入口重编译盖回
  // （判据③）。await＝本单（或被同入口更新单接续）落板才回，调用方的完成语义与旧形同。
  await enqueueCompile(context, uri, false, ensurePanel);
}

/** **编译域**（.v/.sv/.vh）保存钩子：面板开着 + 设置允许 + 文件在（或就是）上一次闭包 → 重算重推。
 *  R144：`.verilogviz.json` 的保存也算触发源——手编绑定表 ⇔ 画布即时生效（bindingsChanged），
 *  编译侧必须同权（⛔ "改画布生效、编译要重按 F5"的两面）；global 表改动与是否在闭包无关，直接重算。 */
export async function recompileOnSave(context: vscode.ExtensionContext, doc: vscode.TextDocument, ensurePanel: EnsurePanel): Promise<void> {
  const isMetaFile = doc.uri.path.endsWith('.verilogviz.json');
  if (!isMetaFile && !isVerilogPath(doc.uri.fsPath)) return;
  if (!(vscode.workspace.getConfiguration('verilogViz').get<boolean>('compile.autoRecompile') ?? true)) return;
  if (!lastJob) return;
  // X9（20 号档·2026-11-20）：面板在场闸——头一句承诺「面板开着」，但这道闸此前只在
  // ensurePanel 的实现里隐着：agent 改闭包内源码 → fs watcher → 面板已关时 enqueueCompile
  // 照排队，ensurePanel 把已关画布**无邀请重开**还抢焦点（openPanel preserveFocus:false）。
  // 补显闸＝关了就是关了，重开那一下只能是用户亲手点的那枪（compileAndShow ⛔ 挂此闸）。
  if (!hostState.panelOpen) return;
  // 入口读一次进本地（T4）：lastJob 会被泵里并发的 compileAndShow 换新——旧形在 inClosure 判完
  // 又把 lastJob.entry 读第二遍＝守卫与目标可以是两颗不同入口（竞窗的小号同款）。
  const entry = lastJob.entry;
  const key = toRel(projectRoot(context), doc.uri).toLowerCase();
  // R160（问题H）：射程＝成功闭包 ∪ 绑定引用（含解析失败的）——只认闭包会在"编译拦下后修文件"时死锁
  const inClosure = isMetaFile || doc.uri.fsPath.toLowerCase() === entry.fsPath.toLowerCase()
    || lastJob.closurePaths.has(key) || lastJob.refs.has(key);
  if (!inClosure) return;
  // T4 起走编译泵：串行＋同入口待发合并（风暴 20 发 ⇒ 在飞 1＋待发并 1），最后一发恒是最新请求。
  await enqueueCompile(context, entry, false, ensurePanel);
}
