// `.djs` 电路文档的 custom editor（片 5-A2）。
// 骨架照微软官方 custom-editor-sample（CustomEditorProvider + CustomDocument + backup/save/revert），
// 差别只有两处：
//   · webview 不吃示例页，吃 `doc.html`（纯画布入口：SandboxCanvas + PromptDialog/ConfirmDialog，无 yosys）；
//   · 消息协议：能力调用沿用 vvh RPC（走 dispatch，与 Panel 同一份）；文档流用单向通知
//     `{vvh:'doc', op}` —— 宿主→webview `init`/`revert`，webview→宿主 `edit`（webview 侧 commit 即推，X18·20 号档摘了 debounce）。
//     ⛔ 不走 CustomDocument 的双向确认协议：SandboxCanvas 的 commit 本就是全量序列化落串，
//     没有增量操作可回放，双向协议只会多一层状态机。脏标/撤销用 edit 事件 + 快照栈兜住。
//
// 真源语义（F1）：沙盒正文从 localStorage 迁到工作区真文件——打开=读盘，保存=宿主写盘
// （webview ⛔ 参与写盘，只负责把最新 content 推上来），Explorer/git/侧边栏沙盒树看到的就是真文件。
import * as vscode from 'vscode';
import { writeWithSnapshotFs } from './snapshots';   // R280／#179
import { utf8Bytes } from '../../shared/utf8Len';   // R238／#170：账上那颗 `bytes` 与桌面 `content.len()` 同一颗单位
import { t } from './i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { dispatchAndReply, projectRoot, registerWebviewSink, unregisterWebviewSink, broadcastBindingsChanged, vscodeFs } from './dispatch';
import { clearActiveCanvas, setActiveCanvas } from './activeCanvas';
import { deliverCanvasAck } from './canvasAck';   // R502 A1：画布回执（sim.* 六颗回程路）的 doc 线递送口
import { ensureDirsMeta, getCircuitsSet, completeFromHits } from './sandboxFiles';
import { setActiveSandboxDoc, subcircuitsOf } from './trees';
import { ProjectStore } from './projectStore';
import { channelOpen, refreshApiContract } from './apiSurface';   // R200／#140：闸②前半（那条线开没开）——文档通道不是任何一颗 tool，不能问 canSurface；R242／#174：这条线不走 `executeTool`，所以自己刷一发生效账
import { auditToolCall, type AuditVerdict } from './apiAudit';   // 同批：这条线的写面从此与桌面同款进账（旧版扩展壳不能写这一行）
import { verdictFor } from '../../shared/apiVerdicts';   // R316／#137：这颗拒单的 verdict 也吃那颗主人（不在调用点手打第二份表）
import { hitsShapeError } from '../../shared/bindingsLayer';   // H2（卷七十九）：doc:completeBindings 的 hits 逐颗闸（⇔ 桌面 complete_bindings_hits_error）
import { sanitizeRel } from './projectStore';   // H2：非空 ctx/file 的路径形状过这颗抛式主人（try/catch 折布尔）
import { rootRel } from './verilogDomain';
import { loadWebviewHtml, webviewRoots } from './webviewAssets';

export const DOC_VIEW_TYPE = 'verilogViz.doc';

/** 部件解析的兄弟文档：同文件夹 + 根目录的全部 `.djs`（gateSystem 的部件源，顶替 localStorage） */
export interface SiblingDoc { name: string, content: string, role: 'part' | 'circuit' }

/* subcircuitsOf 2026-11-23 挪进 trees.ts（沙盒层次树递归下钻也要吃・⛔ 第二套判据）——这里改 import。 */

async function readText(uri: vscode.Uri): Promise<string> {
  return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

// 根相对名转交一颗主人（工作区外的文档仍按绝对路径认，⛔ 混进相对名里——口径在 verilogDomain.rootRel）
function relName(root: vscode.Uri, uri: vscode.Uri): string { return rootRel(root, uri); }

export class VvCircuitDocument implements vscode.CustomDocument {
  /** undo 栈帽（R524·21 号档 W18）：长会话无限 push ＝内存无帽涨（每颗一次全量序列化）。
   *  盘上留版帽 KEEP_SNAPSHOTS=20 的同款纪律，这里是会话内 undo 步数：50 步内的 Ctrl+Z 全保，
   *  超帽剪最老（`redo` 是闭包捕获、不读栈，剪枝⛔ 影响 redo）。 */
  private static readonly HISTORY_CAP = 50;

  /** 快照栈：undo 恢复上一版并把 webview 拉回去（custom editor 的 Ctrl+Z 免费档） */
  private readonly _history: string[] = [];

  /** X19（20 号档·2026-11-20）：真脏标——`vscode.CustomDocument` 接口没这颗属性，
   *  旧 `!!(d as any).isDirty` 恒 false（openDocsSnapshot 那张脸永远说「没改」）。
   *  pushEdit 置位、save/saveAs/revert 清零；backup ⛔ 清（热退出备份≠保存）。 */
  isDirty = false;

  /** 正文版本：与桌面 `doc_revision` 同语义——开档/外部重载前进一步，普通编辑不前进。
   *  `saved` 回执带它，画布据此把回执与当前文档对上（扩展壳旧形没这颗键，DocApp 把版本
   *  永远当 0，VS Code 里保存后脏标摘不掉）。 */
  revision = 0;

  constructor(readonly uri: vscode.Uri, public content: string) { }

  /** webview 推来的最新全量序列化（宿主⛔ 主动写盘——落盘只发生在 save/backup） */
  pushEdit(content: string, fire: (e: vscode.CustomDocumentEditEvent<VvCircuitDocument>) => void): void {
    if (content === this.content) return;
    this.isDirty = true;
    const previous = this.content;
    this._history.push(previous);
    if (this._history.length > VvCircuitDocument.HISTORY_CAP) {   // W18：超帽剪最老（undo 保最近 50 步）
      this._history.splice(0, this._history.length - VvCircuitDocument.HISTORY_CAP);
    }
    this.content = content;
    const apply = async (value: string) => {
      this.content = value;
      await this.panel?.webview.postMessage({ vvh: 'doc', op: 'revert', content: value });
    };
    fire({
      document: this,
      label: t('编辑电路'),
      undo: async () => {
        const prev = this._history.pop();
        if (prev !== undefined) await apply(prev);
      },
      redo: async () => { await apply(content); },
    });
  }

  /** resolve 后挂上；revert/undo 要把 webview 拉回去 */
  panel?: vscode.WebviewPanel;

  pushToWebview(msg: unknown): Thenable<boolean> {
    return this.panel ? this.panel.webview.postMessage(msg) : Promise.resolve(false);
  }

  /** CustomDocument 契约：文档关闭（宿主侧唯一钩子；webview 侧的清理挂在 onDidDispose） */
  dispose(): void { this.panel = undefined; }
}

export class VvDocProvider implements vscode.CustomEditorProvider<VvCircuitDocument> {
  private readonly _onDidChange = new vscode.EventEmitter<vscode.CustomDocumentEditEvent<VvCircuitDocument>>();
  readonly onDidChangeCustomDocument = this._onDidChange.event;

  constructor(private readonly _context: vscode.ExtensionContext) { }

  async openCustomDocument(uri: vscode.Uri): Promise<VvCircuitDocument> {
    return new VvCircuitDocument(uri, await readText(uri));
  }

  async resolveCustomEditor(document: VvCircuitDocument, panel: vscode.WebviewPanel): Promise<void> {
    document.panel = panel;
    // R160（问题S）：注册进活文档表——refreshAllTrees 总闸据此把最新 siblings 推给画布
    const track = trackOpenDoc(document);
    panel.onDidDispose(() => track.dispose(), null, this._context.subscriptions);
    // 画布与仿真循环在后台：切走⛔ 停表（retainContext 一关，回来就是重新加载、电路没了）
    panel.webview.options = { enableScripts: true, localResourceRoots: webviewRoots(this._context) };
    // ⚠ dispose 后 `panel.webview` 这个 getter 会当场抛 "Webview is disposed"（真机实测）——
    // 引用必须在 onDidDispose **外面**先取好，回调里只用闭包里这份。
    const webview = panel.webview;

    const sendInit = async () => {
      await document.pushToWebview({
        vvh: 'doc', op: 'init',
        docName: relName(projectRoot(this._context), document.uri),
        content: document.content,
        siblings: await this._siblings(document.uri),
        revision: document.revision,
      });
    };

    webview.onDidReceiveMessage(async (msg: any) => {
      if (!msg || typeof msg.vvh !== 'string') return;
      // 官方 sample 的就绪握手：webview 挂载完先发 ready，宿主这才发 init——
      // ⛔ 在 html 赋值后立刻 postMessage：webview 没装载完时消息会**被丢弃**（真机实测＝黑屏画布）。
      if (msg.vvh === 'doc' && msg.op === 'ready') { void sendInit(); return; }
      if (msg.vvh === 'doc' && msg.op === 'edit') {
        // #134：`content` 缺或不是字符串＝坏信封，⛔ 折成空串继续（那会把用户那份 `.djs` 清空，
        // 还会被 VS Code 标成"有未保存的修改"＝一份谁都没画过的空档）。显式空串是合法的清空，照写。
        if (typeof msg.content !== 'string') {
          void document.pushToWebview({
            vvh: 'doc', op: 'revert',
            docName: relName(projectRoot(this._context), document.uri),
            content: document.content, reason: 'missingContent',
          });
          void vscode.window.showErrorMessage(t('这份画布没被保存：信封没带正文，盘上那份原样保留。'));
          // R316：这一支从此也上账——桌面同一次坏信封记的是一行 `verdict_for(BAD_ARGS)`（＝`error`）＋那句 why，
          // 而扩展壳旧形只弹 toast ⇒ `sys.selfCheck` 的 denials 两壳⛔ 能対账（#140 那一族最后一张哑着的脸：
          // 成功与端点拒都已进账，剩这颗坏信封没进）。那句 why 与桌面逐字同串（同一颗枪两壳交回两种话＝账⛔ 能并读）。
          const whyMissing = 'doc:edit 信封没带正文（content 缺或不是字符串），已保留盘上那份';
          auditToolCall(this._context, {
            ref: 'doc:edit', subject: 'ui', channel: 'doc',
            verdict: verdictFor('BAD_ARGS') as AuditVerdict, ms: 0,
            args: { reason: 'missingContent' }, note: whyMissing,
          });
          return;
        }
        const content = msg.content;
        // R200／#140：闸②的**前半**——文档通道那条线此刻开没开。旧版这条线两壳都⛔ 过任何闸，
        // 于是工程写 `surfacesGlobal:{rpc:false}` 裁掉画布问宿主的 RPC 之后，画布照旧经 `doc:edit` 写盘。
        // ⛔ 动盘、⛔ `revert`：revert 的语义是"拿磁盘真值盖回画布"，那是**写失败**那一支的修法；
        // 策略拒掉时用户刚画的东西还在画布上，盖一次＝替他把工作删了。发的是 `editRefused`＋上账。
        // R242／#174：问闸之前先把生效账**现读一发**——桌面同一条线在每一发头上重折（`protocol.rs::doc_line_closed`
        // 调 `gates::effective(&root)`），扩展壳旧形只在 activate 折一次 ⇒ 工程写下 `surfacesGlobal.doc=false`
        // 之后桌面下一发就拒、这边照旧让用户写盘（⛔ 重启窗口那句也随之内消：改完下一发即生效）。
        await refreshApiContract(this._context);
        if (!channelOpen('doc')) {
          const why = '.vv/api.json → surfacesGlobal.doc=false';
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'edit', reason: 'surfaceDenied', why });
          auditToolCall(this._context, { ref: 'doc:edit', subject: 'ui', channel: 'doc', verdict: 'surface-denied', ms: 0, args: { bytes: utf8Bytes(content) }, note: why });
          return;
        }
        document.pushEdit(content, (e) => this._onDidChange.fire(e));
        // 这条线的下落从此也进账（#140 的第二半：旧版扩展壳对 `doc:edit` **连一行账都⛔ 写**，
        // 而桌面记 `auto`——同一次画布写盘，两壳两种账，`sys.selfCheck` 的 denials 从此⛔ 能対账）。
        auditToolCall(this._context, { ref: 'doc:edit', subject: 'ui', channel: 'doc', verdict: 'auto', ms: 0, args: { bytes: utf8Bytes(content) } });
        // 沙盒层次树跟随：编辑改变子电路实例集合时上报（trees.ts 的 activeSandboxDoc）
        setActiveSandboxDoc(relName(projectRoot(this._context), document.uri), subcircuitsOf(content));
        return;
      }
      // UI-PENDING-61-2：关闭守卫/换档前的「把最新正文交给宿主并等回执」。
      // `edit` 在扩展壳只标脏（VS Code 的 Ctrl+S 契约），不能当保存用；本臂当场写盘并回
      // `saved`（带 revision＋bytes），DocApp 才敢摘掉 tab 的 ● 并允许关闭。
      if (msg.vvh === 'doc' && msg.op === 'save') {
        if (typeof msg.content !== 'string') {
          const why = 'doc:save 信封没带正文（content 缺或不是字符串），已保留盘上那份';
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'save', reason: 'missingContent', why });
          auditToolCall(this._context, { ref: 'doc:save', subject: 'ui', channel: 'doc', verdict: verdictFor('BAD_ARGS') as AuditVerdict, ms: 0, args: { reason: 'missingContent' }, note: why });
          return;
        }
        await refreshApiContract(this._context);
        if (!channelOpen('doc')) {
          const why = '.vv/api.json → surfacesGlobal.doc=false';
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'save', reason: 'surfaceDenied', why });
          auditToolCall(this._context, { ref: 'doc:save', subject: 'ui', channel: 'doc', verdict: 'surface-denied', ms: 0, args: { bytes: utf8Bytes(msg.content) }, note: why });
          return;
        }
        const content = msg.content;
        const t0 = Date.now();
        try {
          await writeWithSnapshotFs(document.uri, new TextEncoder().encode(content));
          document.content = content;
          document.isDirty = false;
          const bytes = utf8Bytes(content);
          await document.pushToWebview({
            vvh: 'doc', op: 'saved',
            docName: relName(projectRoot(this._context), document.uri),
            revision: document.revision, bytes,
          });
          auditToolCall(this._context, { ref: 'doc:save', subject: 'ui', channel: 'doc', verdict: 'auto', ms: Date.now() - t0, args: { bytes } });
        } catch (e) {
          const why = String(e instanceof Error ? e.message : e);
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'save', reason: 'writeFailed', why });
          auditToolCall(this._context, { ref: 'doc:save', subject: 'ui', channel: 'doc', verdict: 'error', ms: Date.now() - t0, args: { bytes: utf8Bytes(content) }, note: why });
        }
        return;
      }
      // R146 绑定完整性：画布提示条「写全配置」交来**实解真相**（autoHits pairs），
      // 落该文档目录层的 .verilogviz.json；写完回推 bindingsWritten，画布清账重展＝条自灭。
      if (msg.vvh === 'doc' && msg.op === 'completeBindings') {
        // 同一条线的第二颗写面（落该文档目录层的绑定表），闸②前半同问（R200／#140）；生效账也同刷一发（R242／#174）。
        await refreshApiContract(this._context);
        if (!channelOpen('doc')) {
          const why = '.vv/api.json → surfacesGlobal.doc=false';
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'completeBindings', reason: 'surfaceDenied', why });
          auditToolCall(this._context, { ref: 'doc:completeBindings', subject: 'ui', channel: 'doc', verdict: 'surface-denied', ms: 0, args: { op: 'completeBindings' }, note: why });
          return;
        }
        // R323／#201：两支形状闸——`docName` 给了但⛔ 是字符串（旧形 `String()` 把数字消毒成怪名、把表写进
        // 那层，而桌面退回当前文档＝同一份坏信封两种下落）与 `hits` 缺失或⛔ 是数组（旧形两壳都折成空批
        // ＝回 `bindingsWritten:0` 而账记 auto，#178 那族「报成功而零行」）。拒单＝`editRefused` 上屏＋
        // `BAD_REQUEST` 上账（⛔ 静默 no-op、⛔ 让用户猜哪颗键打错，why 与桌面逐字同串）；显式 `[]` 照收
        // （「这批就是零张」是调用方说得出的真话）；缺 `docName`／空串照收（没指名＝当前文档）。
        if (msg.docName !== undefined && typeof msg.docName !== 'string') {
          const why = 'doc:completeBindings 信封的 docName 给了但不是字符串（旧形两壳一张消毒成怪名写表、一张退回当前文档），已拒这一枪没动盘';
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'completeBindings', reason: 'badDocName', why });
          auditToolCall(this._context, { ref: 'doc:completeBindings', subject: 'ui', channel: 'doc', verdict: verdictFor('BAD_REQUEST') as AuditVerdict, ms: 0, args: { op: 'completeBindings', reason: 'badDocName' }, note: why });
          return;
        }
        if (!Array.isArray(msg.hits)) {
          const why = 'doc:completeBindings 信封的 hits 缺失或不是数组（「这批就是零张」要显式交 []），已拒这一枪没动盘';
          void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'completeBindings', reason: 'badHits', why });
          auditToolCall(this._context, { ref: 'doc:completeBindings', subject: 'ui', channel: 'doc', verdict: verdictFor('BAD_REQUEST') as AuditVerdict, ms: 0, args: { op: 'completeBindings', reason: 'badHits' }, note: why });
          return;
        }
        // H2（账本卷七十九）：信封过了还得**逐颗**过（`hitsShapeError`＝shapeHit 形状＋非空 ctx/file 过
        // `sanitizeRel`；⇔ 桌面 complete_bindings_hits_error，reason 复用 badHits——⛔ 新造 token，画布按
        // reason 分支）。旧形红脸：数字 ctx 折进 completePlan 炸 TypeError ⇒ bindingsWriteFailed（错归因到
        // 「写失败」）；name 含 `::` ⇒ 三段键真落表；绝对 file 照收。坏一颗＝整枪拒（⛔ 静默跳过）。
        {
          const shapeWhy = hitsShapeError(msg.hits, (s) => { try { sanitizeRel(s); return true; } catch { return false; } });
          if (shapeWhy) {
            const why = `doc:completeBindings 没动：${shapeWhy}；已拒这一枪没动盘`;
            void document.pushToWebview({ vvh: 'doc', op: 'editRefused', refused: 'completeBindings', reason: 'badHits', why });
            auditToolCall(this._context, { ref: 'doc:completeBindings', subject: 'ui', channel: 'doc', verdict: verdictFor('BAD_REQUEST') as AuditVerdict, ms: 0, args: { op: 'completeBindings', reason: 'badHits' }, note: why });
            return;
          }
        }
        const docName = msg.docName || relName(projectRoot(this._context), document.uri);
        try {
          const done = await completeFromHits(this._context, docName, msg.hits);
          auditToolCall(this._context, { ref: 'doc:completeBindings', subject: 'ui', channel: 'doc', verdict: 'auto', ms: 0, args: { written: done.length } });
          await document.pushToWebview({ vvh: 'doc', op: 'bindingsWritten', written: done.length });
          broadcastBindingsChanged();
        } catch (e) {
          const why = String(e instanceof Error ? e.message : e);
          auditToolCall(this._context, { ref: 'doc:completeBindings', subject: 'ui', channel: 'doc', verdict: 'error', ms: 0, args: { op: 'completeBindings' }, note: why });
          // R273／#188：落盘失败也要有一张**画布上的脸**。旧形只发一颗原生 toast（画布那条提示条⛔ 收到任何回执＝
          // 不会自灭，用户视角是"按了没反应"），而桌面壳连 toast 都⛔ 有＝同一次失败两壳两种下落。
          // ⛔ 复用 `revert`／`bindingsWritten`：前者语义是"盖回磁盘真值"（这里画布⛔ 该动），后者是一句成功回执。
          void document.pushToWebview({ vvh: 'doc', op: 'bindingsWriteFailed', docName, reason: 'writeFailed', why });
          void vscode.window.showErrorMessage(t('写全绑定失败：{err}', { err: why }));
        }
        return;
      }
      // R502 A1：画布回执（sim.* 六颗的回程路）——vvh='res' 的信封 ⛔ 走 dispatch，递进 canvasAck
      // 等待表（deliver 自滤 op='canvasAck'＋非空 id；doc 线上行只此一族会发 res）。
      if (msg.vvh === 'res') { deliverCanvasAck(msg); return; }
      if (msg.vvh !== 'req' || typeof msg.id !== 'string') return;
      // 回包形状与 Panel 那条线同一份主人（dispatch.ts）
      await dispatchAndReply(this._context, (m) => { void webview.postMessage(m); }, msg);
    }, null, this._context.subscriptions);

    panel.onDidDispose(() => {
      clearActiveCanvas(webview);
      unregisterWebviewSink(webview);
      if (document.panel === panel) document.panel = undefined;
    }, null, this._context.subscriptions);

    const html = await loadWebviewHtml(this._context, webview, 'doc.html');
    webview.html = html ?? this._missingEntryHtml();
    setActiveCanvas(webview, 'doc');
    registerWebviewSink(webview);
    // 沙盒层次树：打开文档即上报它的子电路实例
    setActiveSandboxDoc(relName(projectRoot(this._context), document.uri), subcircuitsOf(document.content));
  }

  async saveCustomDocument(document: VvCircuitDocument, _token: vscode.CancellationToken): Promise<void> {
    await writeWithSnapshotFs(document.uri, new TextEncoder().encode(document.content));   // R280／#179 画布 Cmd-S
    document.isDirty = false;   // X19：真落了盘才算干净
    // UI-PENDING-61-2：Ctrl+S 也要有回执——否则 DocApp 的 ● 永远摘不掉；
    // 同 revision＋同字节数才认（画布侧已按当前字节数二次校验，保存途中再画一笔不会误清）。
    await document.pushToWebview({
      vvh: 'doc', op: 'saved',
      docName: relName(projectRoot(this._context), document.uri),
      revision: document.revision, bytes: utf8Bytes(document.content),
    });
  }

  async saveCustomDocumentAs(document: VvCircuitDocument, destination: vscode.Uri, _token: vscode.CancellationToken): Promise<void> {
    await writeWithSnapshotFs(destination, new TextEncoder().encode(document.content));   // R280／#179 画布另存
    document.isDirty = false;   // X19：另存也是一次真落盘
    await document.pushToWebview({
      vvh: 'doc', op: 'saved',
      docName: relName(projectRoot(this._context), document.uri),
      revision: document.revision, bytes: utf8Bytes(document.content),
    });
  }

  async revertCustomDocument(document: VvCircuitDocument, _token: vscode.CancellationToken): Promise<void> {
    // W2（21 号档·2026-11-20）：本体一颗主人搬模块级（revertDocFromDisk）——快照退回后的
    // 推送与这颗契约面共用同一颗（⛔ 两份）。
    await revertDocFromDisk(this._context, document);
  }

  async backupCustomDocument(document: VvCircuitDocument, context: vscode.CustomDocumentBackupContext, _token: vscode.CancellationToken): Promise<vscode.CustomDocumentBackup> {
    const destination = context.destination;
    await writeWithSnapshotFs(destination, new TextEncoder().encode(document.content));   // R280／#179 画布另存
    return { id: destination.toString(), delete: async () => { await vscode.workspace.fs.delete(destination, { useTrash: false }); } };
  }

  /** 部件源：同文件夹 + 根目录的其余 `.djs`（打开时读死一份；外部改盘走 revert/重开）。
   *  role：`.verilogviz.json` 的 circuits 名单是**显式取消**表（缺省全部件——refreshGates/
   *  绑定解析都靠它），在名单里的才降为 circuit。 */
  private async _siblings(docUri: vscode.Uri): Promise<SiblingDoc[]> {
    return siblingsOf(this._context, docUri);
  }

  private _missingEntryHtml(): string {
    return `<!DOCTYPE html><html lang="zh-CN"><body style="font-family:var(--vscode-font-family);padding:2em">
      找不到画布文档入口（doc.html）。<br><br>
      先跑 <code>pnpm build</code>（产出 <code>dist/doc.html</code>），开发态即可直接打开；
      打包分发时再跑 <code>pnpm webview:sync</code> 把产物复制进 <code>extension/webview/</code>。
    </body></html>`;
  }
}

/** W2（21 号档·2026-11-20）：把一颗已开画布拉回盘上真值——revert 通道的本体一颗主人。
 *  CustomDocument 契约的 revert 与快照退回后的推送（dispatch 'restoreSnapshot' 臂经
 *  `revertOpenDocByRel` 进来）共用这颗。信封带 docName：webview 那侧 init|revert 的兜底是
 *  `d.docName || 'circuit.djs'`——不带＝docNameRef 被盖成兜底名（handleBind 落盘与快照坞
 *  docPath 全跟着指错档）。 */
export async function revertDocFromDisk(context: vscode.ExtensionContext, doc: VvCircuitDocument): Promise<void> {
  doc.content = await readText(doc.uri);
  doc.isDirty = false;   // X19：revert＝回到盘上那份＝干净
  doc.revision += 1;     // 盘上正文换代——旧画布的 baseRevision 从此对不上
  await doc.pushToWebview({
    vvh: 'doc', op: 'revert',
    docName: relName(projectRoot(context), doc.uri),
    content: doc.content,
    revision: doc.revision,
    siblings: await siblingsOf(context, doc.uri),
  });
}

/** R160（批2问题S）：部件源此前＝**打开时快照**——新建/删除/改名 .djs 后，已开的画布永远
 *  看不见新部件（真机实锤：child.djs 画布的部件清单到关页也不会出 demo.djs）。
 *  修向＝活文档注册表 + refreshAllDocSiblings：宿主 refreshAllTrees 总闸顺带把最新
 *  siblings 推给每一颗画布（webview 侧 DocApp 认 `op:'siblings'` 重挂部件源并刷 gates）。 */
const openDocs = new Set<VvCircuitDocument>();

export function trackOpenDoc(doc: VvCircuitDocument): vscode.Disposable {
  openDocs.add(doc);
  return { dispose: () => { openDocs.delete(doc); } } as vscode.Disposable;
}

/** 活画布清单（R160 批次四 sys.ctxSnapshot 用，P10）：画布隐藏时 panel dispose＝只含可见画布（S 案在册语义）。
 *  X19（20 号档）：dirty 读真脏标（VvCircuitDocument.isDirty）——旧 `!!(d as any).isDirty` 恒 false。 */
export function openDocsSnapshot(): Array<{ name: string; dirty: boolean }> {
  return [...openDocs].map((d) => ({ name: d.uri.fsPath.replace(/\\/g, '/'), dirty: d.isDirty }));
}

/** W2（21 号档）：快照退回（rollback.restoreSnapshot）写盘后，把**已开的同名画布**一并拉回
 *  盘上真值。VS Code 对已开 custom editor 的 openWith 只是 reveal——不重跑 resolveCustomEditor、
 *  不重走 ready→init 握手（桌面壳这半由 Rust open_doc 重推 init 兜住）；不推＝画布停在退回前
 *  那份（真源两截），下一步保存就把退回版盖掉。没开的静默空转（盘已是真相）；回包＝拉回几颗。 */
export async function revertOpenDocByRel(context: vscode.ExtensionContext, rel: string): Promise<number> {
  const root = projectRoot(context);
  let reverted = 0;
  for (const doc of openDocs) {
    if (relName(root, doc.uri) !== rel) continue;
    try { await revertDocFromDisk(context, doc); reverted += 1; } catch { /* 单颗拉回失败不拦回包（多半正在 dispose） */ }
  }
  return reverted;
}

export async function refreshAllDocSiblings(context: vscode.ExtensionContext): Promise<void> {
  for (const doc of openDocs) {
    try {
      await doc.pushToWebview({ vvh: 'doc', op: 'siblings', siblings: await siblingsOf(context, doc.uri) });
    } catch { /* 单颗推送失败不拦其余（多半正在 dispose） */ }
  }
}

/** 部件源生成的一颗主人（provider._siblings 与 refreshAllDocSiblings 共用语义）。 */
async function siblingsOf(context: vscode.ExtensionContext, docUri: vscode.Uri): Promise<SiblingDoc[]> {
  const root = projectRoot(context);
  const docRel = relName(root, docUri);
  const docDir = docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : '';
  // R137：目录里有部件（.djs）就保证该目录的 .verilogviz.json 存在（可见可手编，已存在不覆盖）
  try { await ensureDirsMeta(context, [docRel]); } catch { /* 建表失败不拦装载 */ }
  try {
    const [tree, circuits] = await Promise.all([
      new ProjectStore(vscodeFs(root), '@root').listSandboxTree(),
      getCircuitsSet(context),
    ]);
    const names = tree.files
      .map((f) => f.name)
      .filter((n) => n !== docRel)
      // R145：⛔ 再限"同级+根"——绑定值可以指任何目录（`alt/impl.djs`、`../shared/x.djs`），
      // 候选集缺了它们时**越层记录永远撞不上**＝"录了没生效"的另一条真通路。
      // 层级优先归打分管（resolvePartRef 的 scope score：同级>根>其他），这里只负责全量给到。
      .sort((a, b) => {
        const da = a.includes('/') ? a.slice(0, a.lastIndexOf('/')) : '';
        const db = b.includes('/') ? b.slice(0, b.lastIndexOf('/')) : '';
        const pa = (n: string) => (n === docDir ? 0 : n === '' ? 1 : 2);
        return pa(da) - pa(db) || a.localeCompare(b);
      });
    const out: SiblingDoc[] = [];
    for (const name of names) {
      try {
        out.push({
          name, content: await readText(vscode.Uri.joinPath(root, ...name.split('/'))),
          role: circuits.has(name) ? 'circuit' : 'part',
        });
      } catch { /* 读不到的跳过 */ }
    }
    return out;
  } catch { return []; }
}
