// ============================================================================
// 统一调用层·文件系统工具族（批次一，2026-10-17）：把刚 stabilized 的文件系统机械体
// 以 headless handler 形态上账。对话框/编辑器打开等 UI 归命令层（shell），工具层⛔ 弹 UI
// （唯一例外：requiresApproval 的 HITL 弹窗在 executeTool，非交互调用方才见）。
// registry（本文件：title/description/schema/handler）与契约 JSON（perm/sideEffects/surfaces/
// ref/requiresApproval）一一对齐——apiDoc.test 钉死孤儿，docs/API_REFERENCE.md 生成防漂移。
// ============================================================================
import * as vscode from 'vscode';
import { registerTool, argUri, argUriScoped, argUriScopeOf, assertNotDisaster, outsideMark, outsidePermNow, ToolError } from './toolRegistry';
import { broadcastBindingsChanged, projectRoot } from './dispatch';
import { rootRel } from './verilogDomain';
import { writeWithSnapshotFs, snapshotBeforeDelete, collectDeleteSnapshot, type DeleteCollect } from './snapshots';   // R280／#179＋删除留版（2026-11-04）
import { integrityDirHit } from '../../shared/projectScan';
import {
  moveToFile, renameEntry, deleteEntry, importFromUris, duplicateFile, duplicateFolder,
} from './sandboxFiles';
import { createVerilogFile, createSandboxFile, createFolder, refuseExcludedDirsRel } from './examples';
import { sanitizeNameInput } from './naming';
import { detectLinkEscape, escapeWhy } from './linkEscape';   // R456 P0-①：真路径父链逃逸闸（对齐桌面 refuse_link_escape）
import { t } from './i18n';   // approvalWhen 那句「目标在工程外」过翻译表（两档宿主同口径）
import { isFileAbsent } from '../../shared/fsReadState';

/** 在场与形态闸（桌面 fs 写族存在判镜像，2026-11-07 行为差扫查真修）：不在盘上＝NOT_FOUND 如实说。
 *  旧形三族下落全是谎——rename/move 折 BAD_REQUEST 念「目标占用/自环」（真因是不在盘上）、
 *  delete/duplicate 裸抛折 HANDLER_ERROR（R187：调用方的路径笔误⛔ 让 HANDLER_ERROR 顶缸）。 */
async function statOrNotFound(uri: vscode.Uri, rel: string, toolId: string, verb: string): Promise<{ type?: number }> {
  try { return await vscode.workspace.fs.stat(uri) as { type?: number }; }
  catch { throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] ${toolId} 没${verb}：${rel} 不在盘上`, '', '先 res.listProject 看树上现在有什么（路径笔误占大头）'); }
}

/** R491 §8.4-3：diff 预览的高亮语言映射——本扩展贡献 verilog(.v/.vh)／systemverilog(.sv/.svh)
 *  （package.json contributes.languages），.md→markdown、其余 plaintext（⛔ 自创语言 id＝编辑器
 *  不认，静默无高亮）。R503 起导出：回退卡的 diff 预览（rollback.ts::restoreDiffPreview）吃同一颗主人。 */
export function diffLanguageOf(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.v') || lower.endsWith('.vh')) return 'verilog';
  if (lower.endsWith('.sv') || lower.endsWith('.svh')) return 'systemverilog';
  if (lower.endsWith('.md')) return 'markdown';
  return 'plaintext';
}

let registered = false;

const uriOut = (u: vscode.Uri): { uri: string } => ({ uri: u.fsPath.replace(/\\/g, '/') });

/** 2026-11-04 工程内松绑（用户拍板「项目内默认允许，不受 MCP 限制」）：后缀白名单摘除——
 *  工程内任意文本文件都能写（R386 桌面侧早已撤白名单；扩展壳这半颗此前由 tauriMirror 钉着"照旧"，
 *  本批反转＝两侧都不许再长回来）。**防破坏面保留**：结构化产物仍有自己的主人（.djs 归编辑器、
 *  绑定表归 bindings.set/complete）——从这颗工具写下去＝绕开那些主人的纪律 ⇒ 拒。
 *  2MB 帽／排除目录拒写／父目录闸照旧（那是防呆不是限能力）。 */
/** 正文帽＝与读那一族同一档（本壳读帽正本 `SOURCE_READ_CAP_BYTES`＝2MB）。
 *  旧值 256KB 与读帽不对称：300KB 的档编辑器打得开（走 2MB 读帽）、Ctrl+S 走这颗当场 TOO_LARGE
 *  ＝"打得开・改得动・存不了"。提到 2MB 与读帽对齐；Rust 镜像同值由 tauriMirror ①-c 钉。
 *  R515（17 号档 M1·扩展臂）起 export：dispatch.ts 的 saveExportFile 非交互臂吃同一颗帽
 *  （桌面 save_export_at 的 TEXT_WRITE_CAP 对位）——帽值单源，⛔ 在 dispatch 再抄一份。 */
export const TEXT_WRITE_CAP = 2048 * 1024;

/** R529/X4：fs.delete 的单槽备忘——approvalWhen 收完的删除留版收集暂存这里，handler 键中即复用
 *  （免弹路径里预检与留版本就毫秒级相邻，重读一遍盘＝双倍读＋读间漂移窗）；单槽＝只认最后一发
 *  预检，键不中/直调 handler＝回退现收集（并发与旁路的下落照旧，⛔ 谎报快照）。 */
let fsDeletePrecheck: { uri: string; collect: DeleteCollect } | undefined;

/** 上账入口（activate 调一次；重复调用幂等跳过）。 */
export function registerFilesystemTools(): void {
  if (registered) return;
  registered = true;

  registerTool({
    id: 'fs.rename', title: '重命名', description: '重命名文件或目录；绑定值/`宿主::`前缀键/根表 circuits 随迁（G1）。输入经单段消毒（`../` 无法逃出工作区）。名字无效/与现名相同/目标被占用 ⇒ 报错（⛔ 静默 ok:false）。',
    schema: { type: 'object', properties: { uri: { type: 'string', description: '目标文件/目录（根相对或 fsPath/file: uri）' }, newName: { type: 'string', description: '新名字（单段）' } }, required: ['uri', 'newName'] },
    // 逃生舱三档（2026-11-04 用户拍板）：工程内/full 档不问；ask 档未授权＝三选一授权弹窗；
    // auto 档工程外 rename＝破坏性，逐枪要人点头（工程内照旧免弹）
    approvalWhen: (ctx, a) => {
      const s = argUriScopeOf(a.uri, projectRoot(ctx));
      assertNotDisaster(s, 'fs.rename');   // 灾难目标当场 BAD_ARGS——⛔ 进三选一弹窗（允许票开不到灾难级）
      if (!s.outside) return undefined;
      const perm = outsidePermNow(projectRoot(ctx).fsPath);
      if (perm === 'full') return undefined;
      if (perm === 'ask') return { outside: s.rel };
      return { note: t('目标在工程外（逃生舱）：{detail}', { detail: `${s.rel} → 改名为 ${String(a.newName ?? '')}` }) };
    },
    handler: async (ctx, a) => {
      const scope = argUriScoped(a.uri, projectRoot(ctx), 'fs.rename');
      if (!scope.outside) {
        // 跳目录闸（桌面 L1617 同臂）：旧路径与新名（父目录＋消毒后）两头都查——把目录改名成「dist」＝在盲区里造幽灵树
        refuseExcludedDirsRel(scope.rel, 'fs.rename', '改');
        const dirRel = scope.rel.includes('/') ? scope.rel.slice(0, scope.rel.lastIndexOf('/')) : '';
        refuseExcludedDirsRel(`${dirRel ? `${dirRel}/` : ''}${sanitizeNameInput(String(a.newName ?? ''))}`, 'fs.rename', '改');
      }
      await statOrNotFound(scope.uri, scope.rel, 'fs.rename', '改');   // 桌面 L1620 同臂（旧形 BAD_REQUEST 念「占用/重名」＝谎报）
      const target = await renameEntry(ctx, scope.uri, String(a.newName ?? ''));
      // ⚠ 这两种下落**就是**实参问题（重名/无效名），⛔ 裸抛——执行器会把裸抛折成
      //   `[API_HANDLER_ERROR]`＋hint"这颗工具内部炸了（不是你的实参问题）"（toolRegistry.ts:192-195），
      //   那句话会把 agent 推向"查工具内部/原样重试"，而真因是目标名被占用（R168）。
      if (!target) {
        throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] fs.rename 没执行：新名消毒后为空、与现名相同，或目标已存在', '',
          '换一个名字（或先 fs.delete 那颗占用的——fs.rename ⛔ 覆盖已存在的文件）');
      }
      broadcastBindingsChanged();
      return { ok: true, ...uriOut(target), ...outsideMark(scope, target) };
    },
  });

  registerTool({
    id: 'fs.move', title: '移动', description: '移动文件/目录到目标目录；(n) 去重、自环拒、原地 no-op；绑定记录随迁（G1）。',
    schema: { type: 'object', properties: { src: { type: 'string', description: '源文件/目录' }, destDir: { type: 'string', description: '目标目录' } }, required: ['src', 'destDir'] },
    // 逃生舱三档：工程内/full 不问；ask 未授权＝三选一；auto＝破坏性 move 逐枪点头
    approvalWhen: (ctx, a) => {
      const s = argUriScopeOf(a.src, projectRoot(ctx));
      const d = argUriScopeOf(a.destDir, projectRoot(ctx));
      assertNotDisaster(s, 'fs.move', 'src');
      assertNotDisaster(d, 'fs.move', 'destDir');
      if (!s.outside && !d.outside) return undefined;
      const perm = outsidePermNow(projectRoot(ctx).fsPath);
      if (perm === 'full') return undefined;
      if (perm === 'ask') return { outside: s.outside ? s.rel : d.rel };
      return { note: t('目标在工程外（逃生舱）：{detail}', { detail: `${s.rel} → ${d.rel}` }) };
    },
    handler: async (ctx, a) => {
      // 两颗都判（D1-改）：src 与 destDir 各自分域；任一颗在工程外都标进可见性臂（src 优先＝动作主体）
      const srcScope = argUriScoped(a.src, projectRoot(ctx), 'fs.move', 'src');
      const destScope = argUriScoped(a.destDir, projectRoot(ctx), 'fs.move', 'destDir');
      // 跳目录闸（桌面 L2051/2054 同臂）：移出侧与落入侧各查各的——落进 dist/＝搬进去就隐身
      if (!srcScope.outside) refuseExcludedDirsRel(srcScope.rel, 'fs.move', '移');
      if (!destScope.outside) refuseExcludedDirsRel(destScope.rel, 'fs.move', '移');
      // 在场判（桌面 L2056/2060 同臂）：源不在＝NOT_FOUND；目标目录不在（或不是目录）＝NOT_FOUND 指路建夹
      await statOrNotFound(srcScope.uri, srcScope.rel, 'fs.move', '移');
      let dstStat: { type?: number } | null = null;
      try { dstStat = await vscode.workspace.fs.stat(destScope.uri) as { type?: number }; } catch { dstStat = null; }   // ⛔ .catch()：Thenable 只保 .then（E20③ 现形）
      if (!dstStat || dstStat.type !== 2) {
        throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] fs.move 没移：目标目录 ${destScope.rel} 不在盘上（建夹是 fs.createFolder 的活）`, '',
          '先 fs.createFolder 建那一层目录');
      }
      const target = await moveToFile(ctx, srcScope.uri, destScope.uri);
      if (!target) {
        throw new ToolError('BAD_REQUEST', '[API_BAD_REQUEST] fs.move 没执行：目标已占用、目录移进自己子树，或原地移动', '',
          '换个目标目录，或先看 fs.delete／重名让位（(n) 由本工具自动加，⛔ 覆盖别人的文件）');
      }
      broadcastBindingsChanged();
      return { ...uriOut(target), ...(srcScope.outside ? outsideMark(srcScope, target) : outsideMark(destScope, target)) };
    },
  });

  registerTool({
    id: 'fs.delete', title: '删除', description: '删除文件/目录（进回收站）；指向被删内容的绑定/电路名单随清（G1 双路）。工程内免逐次弹窗——前提是删除前已打快照（.vv/snapshots 留版）；快照不可用（二进制/超 2MB/读不动/目录含非常规成员）降级为仍需确认。工程外走三档（ask 弹授权／auto 逐枪点头／full 免问），回包 snapshot=留版槽号。',
    schema: { type: 'object', properties: { uri: { type: 'string', description: '待删除的文件/目录' } }, required: ['uri'] },
    // 三档＋降级预检（2026-11-04 用户拍板）：工程内静态强制审批摘除——快照网兜着才免弹；
    // 快照留不了版＝降级仍需确认（同一颗 modal，⛔ 第三套）。
    approvalWhen: async (ctx, a) => {
      const s = argUriScopeOf(a.uri, projectRoot(ctx));
      assertNotDisaster(s, 'fs.delete');
      // 跳目录闸在快照预检（读盘）**前面**（桌面 L1966 同族纪律：连「在不在盘上」都⛔ 泄漏——
      // 降级卡那句「快照不可用」会把盲区里那颗档的在场性说出去）
      if (!s.outside) refuseExcludedDirsRel(s.rel, 'fs.delete', '删');
      await statOrNotFound(s.uri, s.rel, 'fs.delete', '删');   // 在场判也在快照预检前面（桌面 L1970 同臂：缺源的「快照不可用」卡＝第二颗谎）
      const perm = outsidePermNow(projectRoot(ctx).fsPath);
      if (s.outside) {
        if (perm === 'full') return undefined;
        if (perm === 'ask') return { outside: s.rel };
        return { note: t('目标在工程外（逃生舱）：{detail}', { detail: `删除 ${s.rel}（进回收站）` }) };   // auto：破坏性逐枪
      }
      const collect = await collectDeleteSnapshot(s.uri, rootRel(projectRoot(ctx), s.uri).split('/'));
      fsDeletePrecheck = { uri: s.uri.toString(), collect };   // R529/X4：暂存给 handler 同一发复用（毫秒级窗口，新鲜度无损）
      if (collect.degraded) return { note: t('快照不可用：{why}——删这颗没有回退网兜底', { why: collect.degraded }) };
      return undefined;   // 工程内＋快照可用＝免弹
    },
    handler: async (ctx, a) => {
      const scope = argUriScoped(a.uri, projectRoot(ctx), 'fs.delete');
      if (!scope.outside) refuseExcludedDirsRel(scope.rel, 'fs.delete', '删');   // 跳目录闸（桌面 L1968 同臂；isOwnUi 豁免路的兜底）
      await statOrNotFound(scope.uri, scope.rel, 'fs.delete', '删');   // 在场判（桌面 L1970 同臂；旧形 fs.delete 裸抛折 HANDLER_ERROR＝顶缸）
      // 先留版再删（免弹窗的前提）；降级情形（approvalWhen 没拦到的路径＝isOwnUi 豁免/直调）也照删——
      // 那些路径有人在场，回包 degraded 说透（⛔ 静默没网兜底）。R529/X4：approvalWhen 那遍收集经
      // 单槽备忘复用（键不中＝并发/旁路/降级窗口，回退现收集——双倍读是浪费，谎报快照才是事故）。
      const pre = fsDeletePrecheck;
      fsDeletePrecheck = undefined;   // 键中与否都清槽——handler 已动，旧收集一律视为过期
      const shot = await snapshotBeforeDelete(scope.uri, pre !== undefined && pre.uri === scope.uri.toString() ? pre.collect : undefined);
      await deleteEntry(ctx, scope.uri);
      broadcastBindingsChanged();
      return { ok: true, snapshot: shot.seq, ...(shot.degraded ? { snapshotDegraded: shot.degraded } : {}), ...outsideMark(scope) };
    },
  });

  registerTool({
    id: 'fs.duplicateFile', title: '创建文件副本', description: '同目录 (n) 序号复制；副本角色不随（默认 circuit）。',
    schema: { type: 'object', properties: { uri: { type: 'string' } }, required: ['uri'] },
    // 逃生舱三档：ask 档未授权＝三选一弹窗；auto/full 免弹（非破坏颗无逐枪 HITL）
    approvalWhen: (ctx, a) => {
      const s = argUriScopeOf(a.uri, projectRoot(ctx));
      assertNotDisaster(s, 'fs.duplicateFile');
      return s.outside && outsidePermNow(projectRoot(ctx).fsPath) === 'ask' ? { outside: s.rel } : undefined;
    },
    handler: async (ctx, a) => {
      const scope = argUriScoped(a.uri, projectRoot(ctx), 'fs.duplicateFile');
      if (!scope.outside) refuseExcludedDirsRel(scope.rel, 'fs.duplicateFile', '拷');   // 跳目录闸（桌面 L1694 同臂）
      // 在场与形态（桌面 L1697 同臂）：缺源＝NOT_FOUND；拿目录＝BAD_REQUEST 指路对家
      const stF = await statOrNotFound(scope.uri, scope.rel, 'fs.duplicateFile', '复制');
      if (stF.type === 2) throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] fs.duplicateFile 没复制：${scope.rel} 是目录——文件夹的副本归 fs.duplicateFolder`, '', '换 fs.duplicateFolder');
      const copy = await duplicateFile(ctx, scope.uri);
      return { ok: true, ...uriOut(copy), ...outsideMark(scope, copy) };       // R168：副本名带 (n)，只有这里知道最终名
    },
  });

  registerTool({
    id: 'fs.duplicateFolder', title: '复制文件夹', description: '递归复制 `x`→`x 副本 (n)`；副本含 .djs 时自动配绑定表。',
    schema: { type: 'object', properties: { uri: { type: 'string' } }, required: ['uri'] },
    approvalWhen: (ctx, a) => {
      const s = argUriScopeOf(a.uri, projectRoot(ctx));
      assertNotDisaster(s, 'fs.duplicateFolder');
      return s.outside && outsidePermNow(projectRoot(ctx).fsPath) === 'ask' ? { outside: s.rel } : undefined;
    },
    handler: async (ctx, a) => {
      const scope = argUriScoped(a.uri, projectRoot(ctx), 'fs.duplicateFolder');
      if (!scope.outside) refuseExcludedDirsRel(scope.rel, 'fs.duplicateFolder', '拷');   // 跳目录闸（桌面 L1748 同臂）
      // 在场与形态（桌面 L1751 同臂）：缺源＝NOT_FOUND；拿文件＝BAD_REQUEST 指路对家
      const stD = await statOrNotFound(scope.uri, scope.rel, 'fs.duplicateFolder', '复制');
      if (stD.type !== 2) throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] fs.duplicateFolder 没复制：${scope.rel} 是文件——文件的副本归 fs.duplicateFile`, '', '换 fs.duplicateFile');
      const copy = await duplicateFolder(ctx, scope.uri);
      return { ok: true, ...uriOut(copy), ...outsideMark(scope, copy) };       // R168：`x 副本 (n)` 这颗名只有实现里知道
    },
  });

  registerTool({
    id: 'fs.import', title: '导入文件', description: '把给定的外部文件复制进目标目录：域过滤（exts）+ (n) 去重 + `.djs` 落表。文件选择对话框在调用方（agent 直接给 sources）。',
    schema: {
      type: 'object',
      properties: {
        destDir: { type: 'string', description: '落盘目录' },
        sources: { type: 'array', items: { type: 'string' }, description: '源文件（fsPath/file: uri）列表' },
        exts: { type: 'array', items: { type: 'string' }, description: '放行扩展（缺省 v/sv/djs）' },
      },
      required: ['destDir', 'sources'],
    },
    // 逃生舱三档：工程内/full 不问；ask 未授权＝三选一；auto＝往工程外写文件逐枪点头
    approvalWhen: (ctx, a) => {
      const d = argUriScopeOf(a.destDir, projectRoot(ctx));
      assertNotDisaster(d, 'fs.import', 'destDir');
      if (!d.outside) return undefined;
      const perm = outsidePermNow(projectRoot(ctx).fsPath);
      if (perm === 'full') return undefined;
      if (perm === 'ask') return { outside: d.rel };
      const n = Array.isArray(a.sources) ? a.sources.length : 0;
      return { note: t('目标在工程外（逃生舱）：{detail}', { detail: `${n} 颗源 → ${d.rel}` }) };
    },
    handler: async (ctx, a) => {
      const sources = (Array.isArray(a.sources) ? a.sources : []).map((s) => argUri(s, projectRoot(ctx)));
      // R529/X5：exts 只认 JSON 数组——非数组形在进 handler 前已被执行器的 badTypePaths 类型闸
      // 拒成 BAD_ARGS（schema type:'array'），旧 CSV 串容错支是类型闸之外够不着的死支，摘除
      // （R262：注释跟实现走，⛔ 留着「或 csv 串」骗下一颗读的人）。
      const exts = Array.isArray(a.exts) ? a.exts.map(String) : undefined;
      // ⚠ 只判 destDir（D1-改）：sources 天然在工程外——这颗工具的语义就是把外部文件复制进来
      const destScope = argUriScoped(a.destDir, projectRoot(ctx), 'fs.import', 'destDir');
      // 跳目录闸在落笔前面（⑧ 两壳同批补；桌面 fs_import_tool 同臂）——R474：destDir＝工程根是正当落点
      // （桌面根闸只加 delete/rename/copy，不加 import），空 rel 无目录段可查＝跳；L238 那颗带文件名照查。
      if (!destScope.outside && destScope.rel) refuseExcludedDirsRel(destScope.rel, 'fs.import', '导入');
      // R456（审查 §3.7）：上面只查 destDir，落点其实是 `destDir/basename`——源文件名撞排除集
      // 时仍会拷成幽灵档。按桌面同臂补「拼接后的完整落点」逐源预检（exts 过滤同步，⛔ 误拒被 skip 的源）。
      // 工程外落点跳过是正当的：排除集是工程内扫描口径，工程外已过三档审批卡。
      if (!destScope.outside) {
        const allow = exts ?? ['v', 'sv', 'djs'];
        for (const src of sources) {
          const base = src.path.split('/').filter(Boolean).pop() || 'imported.v';
          const ext = (base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : '').toLowerCase();
          if (!allow.includes(ext)) continue;
          refuseExcludedDirsRel(destScope.rel ? `${destScope.rel}/${base}` : base, 'fs.import', '导入');
        }
      }
      const r = await importFromUris(ctx, destScope.uri, sources, exts);
      if (r.written.length) broadcastBindingsChanged();
      return { ...r, ...outsideMark(destScope) };
    },
  });

  registerTool({
    id: 'fs.copyPath', title: '复制路径', description: '绝对路径进剪贴板（幂等、无副作用）。',
    schema: { type: 'object', properties: { uri: { type: 'string' } }, required: ['uri'] },
    handler: async (ctx, a) => {
      const uri = argUri(a.uri, projectRoot(ctx));
      await vscode.env.clipboard.writeText(uri.fsPath);
      return { path: uri.fsPath.replace(/\\/g, '/') };
    },
  });

  registerTool({
    id: 'fs.revealInOS', title: '在磁盘显示', description: '调用工作台 revealFileInOS 定位文件/目录（幂等）。',
    schema: { type: 'object', properties: { uri: { type: 'string' } }, required: ['uri'] },
    handler: async (ctx, a) => {
      await vscode.commands.executeCommand('revealFileInOS', argUri(a.uri, projectRoot(ctx)));
      return { ok: true };
    },
  });

  registerTool({
    id: 'fs.createFile', title: '新建文件', description: 'kind=verilog：最小可编译模板；kind=sandbox：空画布 `{"cells":[]}` 并落「目录有部件就有表」。编辑器打开归调用方。',
    schema: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: '落盘目录（缺省=项目根）' },
        name: { type: 'string', description: '文件名（可含子路径；后缀自动补）' },
        kind: { type: 'string', enum: ['verilog', 'sandbox'], description: '缺省 verilog' },
      },
      required: ['name'],
    },
    approvalWhen: (ctx, a) => {
      if (!a.dir) return undefined;   // 缺省＝工程根，无工程外面
      const s = argUriScopeOf(a.dir, projectRoot(ctx));
      assertNotDisaster(s, 'fs.createFile', 'dir');
      return s.outside && outsidePermNow(projectRoot(ctx).fsPath) === 'ask' ? { outside: s.rel } : undefined;
    },
    handler: async (ctx, a) => {
      const scope = a.dir ? argUriScoped(a.dir, projectRoot(ctx), 'fs.createFile', 'dir') : undefined;
      // 2026-11-07 块一（真机 vv-perm-tiers 实锤）：目标目录不在（或不是目录）＝NOT_FOUND 指路建夹
      // （与 fs.move 的目标目录臂同句同码同判）——旧形落笔撞 FileNotFound 折 HANDLER_ERROR＝R187 那族顶缸。
      if (scope) {
        let dirStat: { type?: number } | null = null;
        try { dirStat = await vscode.workspace.fs.stat(scope.uri) as { type?: number }; } catch { dirStat = null; }   // ⛔ .catch()：Thenable 只保 .then（E20③ 现形）
        // 2026-11-08（⇔ 桌面 1c05b03 小修②同码同句）：「不在盘上」与「在盘上是文件」分脸——同名不同病，
        // 叠成一颗 NOT_FOUND＝用户照着建夹指引跑一圈还是撞墙。
        if (!dirStat) {
          throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] fs.createFile 没建：目标目录 ${scope.rel} 不在盘上（建夹是 fs.createFolder 的活）`, '', '先 fs.createFolder 建那一层目录');
        }
        if (dirStat.type !== 2) {
          throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] fs.createFile 没建：目标目录 ${scope.rel} 在盘上是**文件**不是目录（路径撞了颗文件——换名或先挪走那颗）`, '', '换名，或先把撞上的那颗文件挪走/删掉');
        }
      }
      // 2026-11-08（⇔ 桌面 1c05b03 小修②同码）：name 中间段被文件挡（'a/b.v' 而 a 是文件）＝BAD_REQUEST
      // 点名第几段——旧形 createDirectory 撞 EEXIST 折 HANDLER_ERROR「不是你的实参问题」＝恰恰是实参问题
      // （R187 族：调用方的路径笔误⛔ 让 HANDLER_ERROR 顶缸）。stat 不在场的段＝跳过（隐式建夹是 schema 在册的
      // 本壳设计，⛔ 误伤；桌面拒隐式建夹的分岔在台账 §四十五-2 待拍板）。
      const nameSegs = String(a.name ?? '').split('/').filter(Boolean);
      let cur = scope ? scope.uri : projectRoot(ctx);
      for (let i = 0; i < nameSegs.length - 1; i++) {
        cur = vscode.Uri.joinPath(cur, nameSegs[i]);
        let st: { type?: number } | null = null;
        try { st = await vscode.workspace.fs.stat(cur) as { type?: number }; } catch { st = null; }   // ⛔ .catch()：同上
        if (st && st.type !== 2) {
          throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] fs.createFile 没建：路径第 ${i + 1} 段「${nameSegs[i]}」在盘上是文件不是目录（撞段那颗＝${cur.fsPath.replace(/\\/g, '/')}）——换名或先挪走它`, '', '换名，或先把撞段的那颗文件挪走/删掉');
        }
      }
      const uri = a.kind === 'sandbox'
        ? await createSandboxFile(ctx, scope ? scope.uri : projectRoot(ctx), String(a.name ?? ''))
        : await createVerilogFile(ctx, scope ? scope.uri : projectRoot(ctx), String(a.name ?? ''));
      if (a.kind === 'sandbox') broadcastBindingsChanged();
      return { ...uriOut(uri), ...(scope ? outsideMark(scope, uri) : {}) };
    },
  });

  registerTool({
    id: 'fs.createFolder', title: '新建文件夹', description: '段级消毒（`..` 逃逸死掉）+递归建目录（可含子路径）。',
    schema: { type: 'object', properties: { dir: { type: 'string' }, name: { type: 'string', description: '可含子路径' } }, required: ['name'] },
    approvalWhen: (ctx, a) => {
      if (!a.dir) return undefined;   // 缺省＝工程根，无工程外面
      const s = argUriScopeOf(a.dir, projectRoot(ctx));
      assertNotDisaster(s, 'fs.createFolder', 'dir');
      return s.outside && outsidePermNow(projectRoot(ctx).fsPath) === 'ask' ? { outside: s.rel } : undefined;
    },
    handler: async (ctx, a) => {
      const scope = a.dir ? argUriScoped(a.dir, projectRoot(ctx), 'fs.createFolder', 'dir') : undefined;
      const made = await createFolder(ctx, scope ? scope.uri : projectRoot(ctx), String(a.name ?? ''));
      return { ...uriOut(made), ...(scope ? outsideMark(scope, made) : {}) };
    },
  });

  // R190・agent 唯一的一条"写正文"路。为什么必须有这颗：R188 把 spawn 出去的 agent 收成有闸默认
  // （原生 Edit/Write/Bash 一律拒），而这一族 52 颗里⛔ 任何一颗能把一段正文写进已有的源码文件——
  // 结果"让 agent 帮我改 .v"这条主用途无路可走。fail-closed 的方向是对的，但产品⛔ 能只有闸门没有门。
  // 射程＝Verilog 源码与说明文本。结构化产物各有自己的主人（`.djs` 归编辑器保存、`.verilogviz.json` 归
  // `bindings.set`／`bindings.complete`、`.vv/*` 归配置层），从这颗工具写下去就是绕开那些主人的纪律 ⇒ 拒。
  registerTool({
    id: 'fs.writeTextFile', title: '写正文',
    description: '把整段 UTF-8 正文写进工程内任意文本文件（覆写式，帽 2MB）；覆写已有文件不再额外确认（覆写前自动留版可回退）；.djs／绑定表（结构化产物有自己的主人）一律拒；工程外写正文仍走 R190 射程纪律（⛔）。',
    schema: {
      type: 'object',
      properties: {
        uri: { type: 'string', description: '目标文件（根相对或 fsPath/file: uri，且必须在当前工程内）' },
        content: { type: 'string', description: '整段新正文（覆写式；这颗工具⛔ diff／补丁语义）' },
        // P1（审查线 D1）：这颗键此前**只长在桌面 schema 上**——执行闸 badTypePaths 看不见它，
        // overwrite:"yes" 被静默折 false 还真落档（桌面 BAD_ARGS＝两壳两张脸）。补声明＝既有闸当场生效，⛔ 新机制。
        overwrite: { type: 'boolean', description: '覆写确认位（本壳覆写前自动留版可回退、⛔ 额外确认——这颗只作类型闸判据）' },
      },
      required: ['uri', 'content'],
    },
    // HITL 那一格先说"动哪一颗、多大一段"：只念 description 的版本让用户点对一颗看不见目标的允许票。
    // R224：那句搬进 `shared/approvalFacts.ts`（那颗旧 `approvalDetail` 钩子⛔ 必填＝同族另两颗
    // 一直缺；且桌面那句漏了 overwrite＝两壳两套话）。此处⛔ 再本地拼一句。
    // R491 §8.4-3：写前 diff 预览惰性钩子——审批卡「查看改动」点了才现读盘上现文折
    //   {old,new,created}（只读⛔ 落笔；落笔是 handler 的事）。旧档非 UTF-8＝undefined
    //   （⛔ 拿替换符形态冒充盘上现文——那枪写面本来也会被 assertUtf8Target 拒，预览不该先撒谎）。
    diffPreview: async (ctx, a) => {
      const root = projectRoot(ctx);
      const target = argUri(a.uri, root);
      let old: Uint8Array | null = null;
      try { old = await vscode.workspace.fs.readFile(target); } catch (e) {
        if (!isFileAbsent(e)) return undefined;
        old = null;
      }
      if (old !== null) {
        try { new TextDecoder('utf-8', { fatal: true }).decode(old); } catch { return undefined; }
      }
      return {
        oldText: old === null ? '' : new TextDecoder().decode(old),
        newText: String(a.content ?? ''),
        created: old === null,
        language: diffLanguageOf(String(a.uri ?? '')),
        title: rootRel(root, target),
      };
    },
    handler: async (ctx, a) => {
      const root = projectRoot(ctx);
      const target = argUri(a.uri, root);
      const rel = rootRel(root, target);
      const res = await writeSourceText(root, rel, String(a.content ?? ''), a.overwrite === true);
      return { ...uriOut(target), bytes: res.bytes, created: res.created, replacedBytes: res.replacedBytes, snapshot: res.snapshot };
    },
  });

  // N4（2026-11-04）：append＝write 的姊妹路。⛔ 盲重放（重放＝同一段再追一遍＝翻倍）——
  // 契约 idempotent ⛔ 给；超时/打断后想确认落没落，sys.readAudit 按 traceId 查账再定。
  registerTool({
    id: 'fs.appendTextFile', title: '追加正文',
    description: '把一段 UTF-8 正文追加到 Verilog 源码或说明文本**末尾**（⛔ 覆盖既有内容；目标不在＝新建，父目录不在＝拒；追加后总长帽 2MB；.djs／绑定表／.vv/* 一律拒，与 fs.writeTextFile 同一套射程纪律；非幂等⛔ 盲重放）。',
    schema: {
      type: 'object',
      properties: {
        uri: { type: 'string', description: '目标文件（根相对或 fsPath/file: uri，且必须在当前工程内）' },
        content: { type: 'string', description: '追加的正文段（原样接到末尾；要换行自己带 \\n）' },
      },
      required: ['uri', 'content'],
    },
    // R494（R491 §7 遗）：追加面的写前 diff 预览——与 fs.writeTextFile 同一颗惰性钩子形，
    //   但右档是**合并预览**（盘上现文＋追加段＝appendSourceText 读旧→拼接→覆写的同款算式），
    //   人看到的是「追完之后整颗档长什么样」。旧档非 UTF-8＝undefined（⛔ 替换符形态冒充——
    //   那枪追加面本来也会被 UTF-8 闸拒）；目标不在＝created 预览（父目录不在的拒留给 handler）。
    diffPreview: async (ctx, a) => {
      const root = projectRoot(ctx);
      const target = argUri(a.uri, root);
      let old: Uint8Array | null = null;
      try { old = await vscode.workspace.fs.readFile(target); } catch (e) {
        if (!isFileAbsent(e)) return undefined;
        old = null;
      }
      if (old !== null) {
        try { new TextDecoder('utf-8', { fatal: true }).decode(old); } catch { return undefined; }
      }
      const oldText = old === null ? '' : new TextDecoder().decode(old);
      return {
        oldText,
        newText: oldText + String(a.content ?? ''),
        created: old === null,
        language: diffLanguageOf(String(a.uri ?? '')),
        title: rootRel(root, target),
      };
    },
    handler: async (ctx, a) => {
      const root = projectRoot(ctx);
      const target = argUri(a.uri, root);
      const res = await appendSourceText(root, rootRel(root, target), String(a.content ?? ''));
      return { ...uriOut(target), ...res };
    },
  });
}

/**
 * R163-A 出口：`fs.writeTextFile` 实体（六道拒单与落笔全在这）——桌面桥 `host.writeTextFile`
 * （dispatch.ts）调同一颗，⛔ 出现第二套射程判断＝两壳分家的开始（vscodeShell 名册锁与 extensionHost
 * 的 R190 真打格各钉一头）。rel＝rootRel 折出的根相对名（根外的折回绝对形状，第一道拦下）。
 */
/** 射程判定（writeSourceText 与 appendSourceText 共一颗主人）：工程外／被跳过目录／后缀三张脸。
 *  文案带 toolId——两颗工具的拒单各说各的名（⛔ 共用成一张脸＝agent 分不清是哪颗拒的）。 */
function assertSourceWriteTarget(root: vscode.Uri, rel: string, toolId: string): { segs: string[]; target: vscode.Uri } {
      const segs = rel.split('/');
      const target = vscode.Uri.joinPath(root, ...segs);
      // 根外＝绝对形状（`rootRel` 对根外的 Uri 折回绝对路径，见那颗函数文件头）
      if (rel.startsWith('..') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) {
        throw new ToolError('BAD_REQUEST',
          `[API_BAD_REQUEST] ${toolId} 没写：目标在工程外（${rel}）`, '',
          '这颗工具只写当前工程内的文件；要改工程外的文件，先把那个文件夹开成工作区');
      }
      // R456 P0-①：词法过了不代表落点真在根内——工程内 junction/symlink 指向根外时，
      // vscode.workspace.fs 会跟随链接把正文写出去。逐级 realpath 查父链，与桌面
      // protocol.rs::refuse_link_escape 同一条纪律（目标还不在盘＝已存在的父链照查）。
      const esc = detectLinkEscape(root.fsPath, target.fsPath);
      if (esc.escaped) {
        throw new ToolError('BAD_REQUEST', escapeWhy(toolId, esc), '',
          '这颗链接指向工程外；改用工程内的真实目录，或先把链接从工程里移除');
      }
      // R476 补漏（R474 漏网）：这颗旧扫描尺把 .github/.vscode/node_modules/dist/target
      // 全当写闸，与已换完整性集的桌面 write_text_at／examples.refuseExcludedDirsRel 分家。
      // 统一到 integrityDirHit（只 .git/.vv；withTail=false＝尾段是文件名不查）。
      const badDir = integrityDirHit(rel, false);
      if (badDir) {
        throw new ToolError('BAD_REQUEST',
          `[API_BAD_REQUEST] ${toolId} 没写：「${badDir}/」是完整性目录（仓库内部与审计账⛔ 归本工具改写）`, '',
          '工程源码树内动手（node_modules/dist/.vscode 等自 R474 起开放；.git/.vv 归仓库与回退网）');
      }
      // 结构化产物黑名单（防破坏＝⛔ 绕过主人）：.djs 归编辑器保存、.verilogviz.json 归 bindings.set/complete
      const baseLower = segs[segs.length - 1].toLowerCase();
      if (baseLower.endsWith('.djs') || baseLower === '.verilogviz.json') {
        throw new ToolError('BAD_REQUEST',
          `[API_BAD_REQUEST] ${toolId} 没写：「${segs[segs.length - 1]}」是结构化产物，有自己的主人`, '',
          '画布文档（.djs）请用编辑器保存那颗；绑定表（.verilogviz.json）请用 bindings.set 或 bindings.complete');
      }
      return { segs, target };
}

/** 非 UTF-8 在档闸（2026-11-08 深测续扫·编辑面）：目标在盘且不是合法 UTF-8 ⇒ 拒（fail-closed）。
 *  死法推演：agent 读档走 `TextDecoder` 降级（替换符）→ 改 → 整写回＝原 GBK/UTF-16 字节静默换成
 *  替换符形态（经典读-改-写回毁档）；append 保旧字节＝造出混编码文件。回退网（快照）兜的是
 *  「写错了能回」，挡不住「没人知道写坏了」——所以拒在落笔前。
 *  判据＝fatal 解码器（⛔ 手抄第二套 UTF-8 判定）。BOM：UTF-8 BOM 合法照过；UTF-16 BOM 与无 BOM
 *  UTF-16（必含 NUL）⇒ 非法照拒＝对的。`old` 给了就用（append 已整读旧档），没给才现读。 */
async function assertUtf8Target(target: vscode.Uri, toolId: string, old?: Uint8Array | null): Promise<void> {
      let bytes = old;
      if (bytes === undefined) {
        try { bytes = await vscode.workspace.fs.readFile(target); } catch { return; }   // 不在＝新建，没这闸的事
      }
      if (bytes === null) return;
      let ok = true;
      try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { ok = false; }
      if (!ok) {
        throw new ToolError('BAD_REQUEST',
          `[API_BAD_REQUEST] ${toolId} 没写：目标文件不是合法 UTF-8（疑似 GBK/UTF-16 旧编码）`, '',
          '先在编辑器里把它转存成 UTF-8（状态栏「编码」→ 以编码保存），再让工具写——直接写会把原字节换成替换符形态＝静默毁档');
      }
}

/** X21（20 号档·2026-11-21）：写并发锁 per-rel——appendSourceText 的「读-拼-写」会互踩，
 *  writeSourceText 的 stat→writeWithSnapshotFs 也会：两枪并发写同档时，快照留版各留各的
 *  「旧版」，但落盘序不保＝后结算的那枪赢，先结算那枪的字节**静默丢**。写链（appendChains
 *  同形：prev.catch 接棒、finally 链尾才摘）兑现「同档两枪写各自完整，顺序不确定但零丢失」。
 *  ⚠ append 与 write 目前各持各的链（本批只给 write 补链，⛔ 顺手并链改 append 的既有行为面）——
 *  同档 append+write 混发仍可能互踩，注册进销账残余。 */
const writeChains = new Map<string, Promise<unknown>>();
export async function writeSourceText(root: vscode.Uri, rel: string, content: string, _overwrite: boolean): Promise<{ bytes: number; created: boolean; replacedBytes: number | null; snapshot: number | null }> {
  const prev = writeChains.get(rel) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(() => writeSourceTextLocked(root, rel, content));
  writeChains.set(rel, next);
  try {
    return await next;
  } finally {
    if (writeChains.get(rel) === next) writeChains.delete(rel);   // 链尾才摘（⛔ 把别人的下一棒摘掉）
  }
}
async function writeSourceTextLocked(root: vscode.Uri, rel: string, content: string): Promise<{ bytes: number; created: boolean; replacedBytes: number | null; snapshot: number | null }> {
      const { segs, target } = assertSourceWriteTarget(root, rel, 'fs.writeTextFile');
      const bytes = new TextEncoder().encode(content);
      if (bytes.byteLength > TEXT_WRITE_CAP) {
        throw new ToolError('TOO_LARGE',
          `[API_TOO_LARGE] fs.writeTextFile 没写：正文 ${bytes.byteLength} 字节超帽 ${TEXT_WRITE_CAP}`, '',
          '分段写，或先 res.readProjectFile 读回来改；整颗大文件不属于这颗工具的用法');
      }
      let onDisk: number | null = null;
      try { onDisk = (await vscode.workspace.fs.stat(target)).size; } catch { onDisk = null; }
      // 2026-11-04 松绑（用户拍板）：overwrite 闸摘除——工程内覆写已有文件不再额外确认；
      // 回退网照旧兜着（writeWithSnapshotFs 覆写前留版，replacedBytes 照报）＝可回退，⛔ 是盲盖。
      // 父目录不在＝NOT_FOUND（⛔ 顺手建目录——那颗主人是 fs.createFolder；路径打错就在这里喊住，⛔ 悄悄长出一棵树）
      const parent = vscode.Uri.joinPath(root, ...segs.slice(0, -1));
      try { await vscode.workspace.fs.stat(parent); } catch {
        throw new ToolError('NOT_FOUND',
          `[API_NOT_FOUND] fs.writeTextFile 没写：父目录不在（${segs.slice(0, -1).join('/') || rel}）`, '',
          '先用 fs.createFolder 建那一层目录，或把文件写到已存在的目录里');
      }
      await assertUtf8Target(target, 'fs.writeTextFile');   // 非 UTF-8 在档＝拒（GBK/UTF-16 整写回＝静默毁档）
      const snap = await writeWithSnapshotFs(target, bytes);   // R280／#179：旧版先留 .vv/snapshots（桌面 fs.writeTextFile 同位）
      return { bytes: bytes.byteLength, created: onDisk === null, replacedBytes: onDisk, snapshot: snap };
}

/** `fs.appendTextFile` 实体（N4，2026-11-04）：追加＝读旧→拼接→整段走 `writeWithSnapshotFs`
 *  （快照回退网与 fs.writeTextFile 同口径；射程三张脸与父目录闸也同——`assertSourceWriteTarget`）。
 *  并发锁 per-rel：「读-拼-写」三步⛔ 原子——同档两枪并发会互踩丢字节（后读的那枪拿着旧
 *  尾巴覆盖先写的那枪）。串行链兑现「两枪各自完整，顺序不确定但零丢失」。
 *  ⚠ 仓库现状没有 .tmp+rename 原子写——`writeWithSnapshotFs` 的原子性＝快照可回，⛔ 自己发明第二套。 */
const appendChains = new Map<string, Promise<unknown>>();
export async function appendSourceText(root: vscode.Uri, rel: string, content: string): Promise<{ bytes: number; appended: number; created: boolean; snapshot: number | null }> {
  const prev = appendChains.get(rel) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(() => appendSourceTextLocked(root, rel, content));
  appendChains.set(rel, next);
  try {
    return await next;
  } finally {
    if (appendChains.get(rel) === next) appendChains.delete(rel);   // 链尾才摘（⛔ 把别人的下一棒摘掉）
  }
}
async function appendSourceTextLocked(root: vscode.Uri, rel: string, content: string): Promise<{ bytes: number; appended: number; created: boolean; snapshot: number | null }> {
      const { segs, target } = assertSourceWriteTarget(root, rel, 'fs.appendTextFile');
      const add = new TextEncoder().encode(content);
      let old: Uint8Array | null = null;
      try { old = await vscode.workspace.fs.readFile(target); } catch { old = null; }
      const total = (old?.byteLength ?? 0) + add.byteLength;
      if (total > TEXT_WRITE_CAP) {
        throw new ToolError('TOO_LARGE',
          `[API_TOO_LARGE] fs.appendTextFile 没写：追加 ${add.byteLength} 字节后总长 ${total} 超帽 ${TEXT_WRITE_CAP}`, '',
          '分段追加，或先 res.readProjectFile 读回来瘦身；整颗大文件不属于这颗工具的用法');
      }
      if (old === null) {
        // 新建那一枪与 write 同招：父目录必须在（⛔ 顺手建目录——路径打错就在这里喊住）
        const parent = vscode.Uri.joinPath(root, ...segs.slice(0, -1));
        try { await vscode.workspace.fs.stat(parent); } catch {
          throw new ToolError('NOT_FOUND',
            `[API_NOT_FOUND] fs.appendTextFile 没写：目标不在且父目录也不在（${segs.slice(0, -1).join('/') || rel}）`, '',
            '先用 fs.createFolder 建那一层目录，或把内容追加到已存在的文件里');
        }
      } else {
        await assertUtf8Target(target, 'fs.appendTextFile', old);   // 非 UTF-8 旧档＝拒（追加＝造混编码文件）
      }
      const merged = new Uint8Array(total);
      if (old) merged.set(old, 0);
      merged.set(add, old?.byteLength ?? 0);
      const snap = await writeWithSnapshotFs(target, merged);
      return { bytes: total, appended: add.byteLength, created: old === null, snapshot: snap };
}
