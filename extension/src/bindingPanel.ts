import * as vscode from 'vscode';
import { projectRoot } from './dispatch';
import { vscodeFs } from './dispatch';
import { META_FILE, openBindingConfig, relFrom, workspaceWriteTrusted } from './sandboxFiles';
import { executeTool, CALLER_UI, toolErrText } from './toolRegistry';
import { scanDefs } from './compilePanel';
import { parseVerilogInstances, parseVerilogModules } from './verilogParseLite';
import { ProjectStore } from './projectStore';
import { isBindingTargetValue, isVerilogPath, rootRel } from './verilogDomain';
import { t } from './i18n';   // i18n：中文原文即键（I18N_DESIGN §二）

const then = <T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> =>
  new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));

// 根相对名转交一颗主人（R153 深度自检：本仓曾有六份各自实现，其中三份截前缀＝盘符大小写一漂就交坏值）
function rel(root: vscode.Uri, uri: vscode.Uri): string { return rootRel(root, uri); }

function basename(rel: string): string {
  const parts = rel.split('/');
  return parts[parts.length - 1];
}

export interface BindingInstance {
  name: string;
  count?: number;
  auto: string | null;
  recorded: string | null;
  /** 2026-10-18 多层点名：深层行的宿主文件（根相对）——R158 后弹窗⛔ 列深层行，字段留作形状兼容 */
  ctx?: string;
  /** 写回/选中主键（R158 起一律＝`<本档根相对名>::<实例名>`，写表层由 tableKey 折成本层相对） */
  key?: string;
  /** recorded 的出处：local＝本档前缀键；global＝链上裸键（手编/agent 全局录）——弹窗 detail 分标 */
  recordedScope?: 'local' | 'global';
}
export interface BindingData {
  docRel: string;
  docName: string;
  mode: 'djs' | 'verilog';
  instances: BindingInstance[];
  parts: string[];
  meta: string;
}

export async function bindingDataFor(context: vscode.ExtensionContext, uri: vscode.Uri): Promise<BindingData> {
  const root = projectRoot(context);
  const docRel = rel(root, uri);
  const dir = docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : '';
  // R160 API 层收编：读也走同一道门（bindings.get＝链合并生效表，与 bindingsForFile 逐字同源）——
  //   账上留一行 read/auto，UI 与 agent 看的是同一张表、同一把闸。
  const recorded = (await executeTool(context, CALLER_UI, 'bindings.get', { doc: docRel }) as { bindings: Record<string, string> }).bindings;
  const store = new ProjectStore(vscodeFs(root), '@root');

  if (/\.djs$/i.test(uri.fsPath)) {
    const content = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri)));
    const tally = new Map<string, number>();
    // R524（21 号档 W17）：坏档＝零实例下落（⛔ 裸抛）——手编/外部工具把 .djs 写坏时弹窗照开，
    //   实例栏空着让人看懂"这份档里读不出实例"，对照 customEditors.subcircuitsOf 同款静默降级。
    let cells: unknown = null;
    try { cells = JSON.parse(content)?.cells; } catch { cells = null; }
    if (Array.isArray(cells)) {
      for (const c of cells as Array<{ type?: string; celltype?: string }>) {
        if (c?.type === 'Subcircuit' && c.celltype) {
          tally.set(String(c.celltype), (tally.get(String(c.celltype)) || 0) + 1);
        }
      }
    }
    const sandbox = await store.listSandboxTree();
    const sandboxFiles = sandbox.files.map((f) => f.name);
    const parts = sandboxFiles
      .filter((n) => n.toLowerCase() !== docRel.toLowerCase())
      .sort((a, b) => a.localeCompare(b));
    // R158 文件级作用域（协议 §5 v0.4，用户实机裁决）：⛔ 深层部件的内部实例进账——那是
    //   "正在渲染的电路"的账，归画布提示条与 audit 命令（collectInstanceHits 两本全层账⛔ 动）。
    //   弹窗丢全层账＝"任何文件点开都近似全量表"的根因之一。
    const instances: BindingInstance[] = [...tally].map(([name, count]) => {
      const recKey1 = `${docRel}::${name}`;
      const rec = recorded[recKey1] || recorded[name] || null;
      let auto: string | null = null;
      if (sandboxFiles.includes(`${dir}/${name}.djs`)) auto = `${dir}/${name}.djs`;
      else if (dir && sandboxFiles.includes(`${name}.djs`)) auto = `${name}.djs`;
      else if (sandboxFiles.includes(`${name}.djs`)) auto = `${name}.djs`;
      return { name, count, auto, recorded: rec, recordedScope: recorded[recKey1] ? 'local' : recorded[name] ? 'global' : undefined, key: recKey1 };
    });
    return {
      docRel,
      docName: docRel,
      mode: 'djs',
      instances,
      parts,
      meta: `${dir ? dir + '/' : ''}${META_FILE}`,
    };
  } else {
    // R158 文件级作用域：只列**本文件**文本里的例化行（⛔ 闭包全文件 tally——
    //   修前右键 top.v 连 adder.v 里的 full_adder 都上榜，每档弹窗近乎同表＝"丢出所有绑定内容"）。
    const content = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri)));
    const tally = new Map<string, number>();
    for (const i of parseVerilogInstances(content)) tally.set(i, (tally.get(i) || 0) + 1);
    const tree = await store.listTree();
    // 候选分域（协议 §5 v0.4）：.v 弹窗只列编译域（.v/.sv/.vh）——修前 .djs 混进候选是
    //   "编译/沙盒配置混用"观感的一半；跨域值（M2：.v 实例→.djs 实现）手编专属。
    const parts = tree.files.map((f) => f.name)
      .filter((n) => n.toLowerCase() !== docRel.toLowerCase())
      .sort((a, b) => a.localeCompare(b));
    // 「自动同名」的一颗主人＝`scanDefs`（模块名 → **真定义它的文件**，全工作区扫，与「写全配置」同源）。
    // 修前这里拿闭包 `job.files` 建索引：闭包只含**已录入绑定**的文件，而这一栏是给**未录入**实例看的
    // ⇒ 按构造永远命不中（面板对每个未录入实例一直报"未绑定"，盘上明明有那颗实现文件看不见）。
    // ⛔ 再回落 .djs 同名：编译侧 closureOf 对未录入实例是断供报错（R152），显示一本用不上的账＝撒谎。
    const defRel = new Map<string, string>();
    for (const [mod, defUri] of await scanDefs()) defRel.set(mod, rel(root, defUri));
    const instances: BindingInstance[] = [...tally].map(([name, count]) => {
      const recKey1 = `${docRel}::${name}`;
      const recRaw = recorded[recKey1] || recorded[name] || null;
      // recorded 值的合法性问一颗主人（原来这里把同一串正则写了两遍，而名单与编译侧已经分岔）
      const rec = recRaw && isBindingTargetValue(recRaw) ? recRaw : null;
      let auto: string | null = defRel.get(name) ?? null;
      if (auto === docRel) auto = null;                     // ⛔ 把自己录成部件
      return { name, count, auto, recorded: recRaw && !auto && !rec ? recRaw : (rec || null), recordedScope: recorded[recKey1] ? 'local' : recorded[name] ? 'global' : undefined, key: recKey1 };
    });
    return {
      docRel,
      docName: docRel,
      mode: 'verilog',
      instances,
      parts,
      meta: `${dir ? dir + '/' : ''}${META_FILE}`,
    };
  }
}

/* ============ R157⑥ 弹窗会话（用户裁决：⛔ 标签页内部页面） ============ */
// 基座**没有** modal WebviewPanel API（vscode.d.ts/实现层双查无——上游公开 API 至今没有这颗），
// "像加文件一样的页签"改不掉；原生弹窗里能承载"实例清单→部件清单→写表→回清单"完整闭环的
// 只有 QuickInput（VS Code 设置/齿轮菜单同款弹层）。WebviewPanel 壳（binding.html）就此退役。
// 语义全保留：一级逐项标注当前生效解析（已录/自动同名/未绑定）、深层行（宿主::前缀键）、
// 写前校验（同一把尺）、表层相对折键、聚焦行（activeItems）、singleton（新会话顶掉旧会话）。

interface BindingPick extends vscode.QuickPickItem {
  key?: string;
  cfg?: boolean;
  clear?: boolean;
  back?: boolean;
}

/** 会话主人（singleton）：新开的弹窗先 dispose 上一颗——⛔ 叠第二颗让人 Esc 两次才退净。 */
let currentQp: vscode.QuickPick<BindingPick> | undefined;

/** 写前校验的一颗主人（原面板 save 路的语义原样搬）：
 *  编译域目标（.v/.sv/.vh）必须真定义该模块、部件域（.djs/.gate）必须存在——违规⛔ 落表。 */
async function validateBindingTarget(context: vscode.ExtensionContext, instName: string, value: string): Promise<string[]> {
  const absOf = (s: string): vscode.Uri => vscode.Uri.joinPath(projectRoot(context), ...s.split('/'));
  if (isVerilogPath(value)) {
    let mods: string[] | null = null;
    try {
      mods = parseVerilogModules(new TextDecoder().decode(await then(vscode.workspace.fs.readFile(absOf(value)))));
    } catch { /* 读失败也要报 */ }
    if (!mods) return [t('「{inst}」→ {value}：文件读取失败，先确认路径存在。', { inst: instName, value })];
    if (!mods.includes(instName)) return [t('「{inst}」→ {value}：该文件里没有名为「{inst}」的模块（它定义的是：{defs}{more}）。', { inst: instName, value, defs: mods.slice(0, 4).join('、') || t('无'), more: mods.length > 4 ? '…' : '' })];
  } else if (/\.(djs|gate)$/i.test(value)) {
    try { await then(vscode.workspace.fs.stat(absOf(value))); }
    catch { return [t('「{inst}」→ {value}：部件文件不存在。', { inst: instName, value })]; }
  }
  return [];
}

export async function openBindingPicker(context: vscode.ExtensionContext, uri: vscode.Uri, focus?: string): Promise<void> {
  // Workspace Trust（2026-11-08）：本弹窗的全部下落都是写表——受限模式整颗拦（⛔ 让人选完才拒）。
  // （R526·W19：feature 名走 t()——英文宿主的受限提示里露脸）
  if (!workspaceWriteTrusted(t('部件绑定'))) return;
  let data = await bindingDataFor(context, uri);
  // 深层行的 key＝根相对前缀（`sub/ctrl.djs::adder`，读侧折叠后的形状）；**进表必须换成
  //   表层目录相对**（`ctrl.djs::adder`）——bindingsForFile 折叠语义按层相对写，两把尺⛔ 混。
  const dirNow = data.docRel.includes('/') ? data.docRel.slice(0, data.docRel.lastIndexOf('/')) : '';
  const tableKey = (k: string): string =>
    k.includes('::') ? `${relFrom(dirNow, k.slice(0, k.lastIndexOf('::')))}${k.slice(k.lastIndexOf('::'))}` : k;

  currentQp?.dispose();
  const qp = vscode.window.createQuickPick<BindingPick>();
  currentQp = qp;
  qp.matchOnDescription = true;
  qp.matchOnDetail = true;

  // ⚠ **单颗弹窗两级导航**（真宿主集成测试实锤的教训）：真 VS Code 同一时刻只显示一颗 QuickPick——
  //   第二颗 show() 会把第一颗顶没并触发其 onDidHide（dispose 链一断，"选完实例弹窗就死"）。
  //   所以一级（实例清单）/二级（部件清单）都换**同一颗** picker 的 items，⛔ 叠第二颗。
  let level: { kind: 'inst' } | { kind: 'part'; instKey: string; instName: string; cur: string } = { kind: 'inst' };

  const renderInst = (): void => {
    level = { kind: 'inst' };
    qp.title = t('部件绑定：{name}', { name: basename(data.docRel) });
    qp.placeholder = t('选实例改绑定；Esc＝完成');
    qp.value = '';
    qp.items = [
      ...data.instances.map((i): BindingPick => ({
        label: i.name,
        description: i.ctx ? t('在 {file} 内', { file: basename(i.ctx) }) : (typeof i.count === 'number' ? `×${i.count}` : ''),
        detail: i.recorded
          ? t('{scope} → {recorded}', { scope: i.recordedScope === 'global' ? t('已录（全局裸键）') : t('已录（本文件）'), recorded: i.recorded })
          : i.auto ? t('自动同名 → {name}（未录入；选部件即固化为本文件记录）', { name: i.auto })
          : t('未绑定——选一个部件文件写入本文件记录'),
        key: i.key ?? `${data.docRel}::${i.name}`,
      })),
      { label: t('$(gear) 打开绑定配置（.verilogviz.json 手改）'), detail: data.meta, cfg: true },
    ];
  };
  const renderPart = (instKey: string, instName: string, cur: string, recorded: string | null): void => {
    level = { kind: 'part', instKey, instName, cur };
    qp.title = t('「{inst}」绑定到部件', { inst: instName });
    qp.placeholder = cur ? t('当前生效：{cur}；Esc/返回行＝回实例清单', { cur }) : t('选部件文件；Esc/返回行＝回实例清单');
    qp.value = '';
    qp.items = [
      { label: t('$(arrow-left) 返回实例清单'), back: true },
      ...(recorded
        ? [{ label: t('$(trash) 清除绑定'), detail: t('删掉记录「{recorded}」（回落同名兜底/未绑定）', { recorded }), clear: true } as BindingPick]
        : []),
      ...data.parts.map((p): BindingPick => ({ label: p, description: p === cur ? t('当前生效') : '' })),
    ];
    if (cur) qp.activeItems = qp.items.filter((it) => it.label === cur);
  };
  renderInst();
  if (focus) qp.activeItems = qp.items.filter((it) => it.key === focus || it.label === focus);

  qp.onDidAccept(() => {
    const sel = qp.activeItems[0];
    if (!sel) return;
    if (level.kind === 'inst') {
      if (sel.cfg) { void openBindingConfig(context, uri); return; }
      const instKey = sel.key!;
      const inst = data.instances.find((i) => (i.key ?? `${data.docRel}::${i.name}`) === instKey);
      renderPart(instKey, sel.label, inst?.recorded || inst?.auto || '', inst?.recorded || null);
      return;
    }
    const partLevel = level;                                   // TS 收窄：走到这里必是 part 级
    if (sel.back) { renderInst(); qp.activeItems = qp.items.filter((it) => it.key === partLevel.instKey); return; }
    const value = sel.clear ? null : sel.label;
    void (async () => {
      if (value) {
        const errs = await validateBindingTarget(context, partLevel.instName, value);
        if (errs.length) { void vscode.window.showErrorMessage(t('绑定未写入：{errs}', { errs: errs.join('；') })); return; }   // 留在二级清单，可改选
      }
      // R160 API 层收编：写走 bindings.set 工具（同 setBinding 的落表语义＝目录层表＋广播；
      //   dir 由文档路径现算，与旧 setBinding 内部同一把尺）。
      const docRel = rel(projectRoot(context), uri);
      await executeTool(context, CALLER_UI, 'bindings.set', {
        dir: docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : '',
        celltype: tableKey(partLevel.instKey), part: value,
      });
      data = await bindingDataFor(context, uri);
      renderInst();
      qp.activeItems = qp.items.filter((it) => it.key === partLevel.instKey);   // 编辑中的那颗行保持选中
    })().catch((e) => void vscode.window.showErrorMessage(t('绑定未写入：{err}', { err: toolErrText(e) })));   // R524（21 号档 W16）：写回半环的拒单/炸单上脸（IIFE 旧形无 catch＝unhandled rejection 静默死）
  });
  qp.onDidHide(() => { if (currentQp === qp) currentQp = undefined; qp.dispose(); });
  qp.show();
}
