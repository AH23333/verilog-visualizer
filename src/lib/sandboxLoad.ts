// 沙盒画布装载库：把白名单 cells JSON 恢复到 paper 上。
//
// 从 SandboxCanvas.tsx 抽出（R35 架构拆分），三个消费方共用同一条实现：
//  - 打开/重建沙盒文件（rebuildFromJson）
//  - 插入内置示例（id 重映射 + 平移）
//  - 「粘贴复制的电路」（主模式复制 → 沙盒任意文件中原样粘贴）
//
// Subcircuit 内部图经 buildInnerGraph 重建（含 IO net 去重，防
// "found id duplicities in ports"），其余器件走 spawnCell 统一路径。

import { buildInnerGraph } from './subcircuit';
import { serializeGraphCells } from './sandboxSerialize';
import { ctorParams } from './deviceParams';
import { resolveDefCells } from './gateSystem';
import { applyMirror, MIRROR_VER_LOCAL } from './cellMirror';

export interface LoadCellsOptions {
  /** 绑定作用域：本画布文件所在文件夹（部件解析优先同文件夹，R39） */
  scope?: string;
  /** id 重映射：oldId → newId（粘贴/多次插入防 id 冲突） */
  idMap?: Map<string, string>;
  /** 位置偏移（模型坐标） */
  dx?: number;
  dy?: number;
  /**
   * R468（r18[8] undo 栈断第三触发器）：忠实还原旗——undo/redo 用。
   * Subcircuit 内部图默认**优先从部件定义现解**（R39/R100：改绑后重开即生效）；但
   * undo/redo 的 rebuild 必须逐字节还原快照，否则 buildInnerGraph 每次造出新内部
   * cell id ⇒ serializePaper 与栈顶漂移 ⇒ undo 的 commit 把漂移当变更推新栈 ⇒
   * redo 永远丢（r18[8] 2→1→1 实测）。faithful=true＝内部图直吃快照 subcircuitGraph。
   */
  faithful?: boolean;
  /**
   * F9（loomy-found 卷三·P2）：吞错面收口——本文件原先 20 处 `try { set(...) } catch {}`
   * 把属性还原失败全静默（真源字段 celltype/net 丢失＝materialize/审计/表解断链的
   * 「看着对其实丢」，R168 载入版）。现在每处失败记一条 LoadLoss，载入完成时聚合
   * 交给调用方（开档路径 toast 一句＋明细进控制台；undo/redo 高频路径 console.warn
   * 防 toast 刷屏）。不传＝零行为变化（渐进接线）。
   */
  onLoss?: (losses: LoadLoss[]) => void;
}

/** F9：一次属性/连线还原失败的记账（kind 区分器件字段 vs 连线构造；id/type 供定位） */
export interface LoadLoss {
  kind: 'cell' | 'wire';
  field: string;
  id?: string;
  type?: string;
  error?: string;
}

/**
 * R113 存档迁移：mirror 从**屏幕语义**换成**器件本地语义**（见 cellMirror 文件头）。
 * 旧存档没有版本标记，按下面的规则还原成新语义：
 *   旧语义下用户点的轴会按当时的 angle 换算成本地轴落地：
 *     angle ∈ {90,270} ⇒ 用户点的 h 落到本地 v、反之亦然；
 *     其它角度 ⇒ 用户点的 h 落到本地 h。
 *   反推即：**带角度的旧器件，h/v 对调**；angle 为 0/180 的不动。
 * 新写出的存档一律带 `mirrorVer: 2`，不再迁移（幂等：迁移只认没有标记的）。
 * ⚠ 版本常量从 cellMirror 导入，序列化侧（sandboxSerialize）也用同一个 ——
 *   两处各写一个数字早晚会对不上。
 */

function migrateMirror(saved: any, cell: any, losses?: LoadLoss[]): boolean {
  const m = saved?.mirror;
  if (!m || typeof m !== 'object') return false;
  const ver = Number(saved?.mirrorVer || 0);
  if (ver >= MIRROR_VER_LOCAL) return !!(m.h || m.v);
  // 旧屏幕语义 → 新本地语义
  let local: { h?: boolean; v?: boolean } | null = null;
  if (m.h || m.v) {
    const a = ((Number(cell?.get?.('angle') || 0) % 360) + 360) % 360;
    const swap = a === 90 || a === 270;
    local = swap ? { h: !!m.v, v: !!m.h } : { h: !!m.h, v: !!m.v };
    if (!local.h && !local.v) local = null;
  }
  // F9：prop 失败＝镜像标记没落上（applyMirror 随后读不到 ⇒ 镜像静默丢）——记账。
  try {
    cell?.prop?.('mirror', local);
  } catch (e) {
    losses?.push({ kind: 'cell', field: 'mirror', id: saved?.id != null ? String(saved.id) : undefined, type: saved?.type != null ? String(saved.type) : undefined, error: e instanceof Error ? e.message : String(e) });
  }
  return !!local;
}

export function loadCells(
  paper: any,
  digitaljs: any,
  json: string,
  spawnCell: (type: string, x: number, y: number, id?: string, extra?: Record<string, any>) => any,
  wireCountRef: { current: number },
  opts: LoadCellsOptions = {},
) {
  // R643：BOM 剥除（纪律＝jsonc.ts:85 正本＋graph 主闸 R642 同批）——宿主解交回的正文
  // BOM 幸存（fileEncoding.ts 在册），记事本存过的 .djs 在此裸 parse＝开档主通道炸。
  const saved = JSON.parse(json.replace(/^\uFEFF/, ''));
  const Graph = (paper.model as any).constructor;
  const { idMap, dx = 0, dy = 0, scope = '', faithful = false } = opts;
  const mapId = (id: any) => (idMap && id != null && idMap.has(String(id))) ? idMap.get(String(id)) : id;
  // F9（loomy-found 卷三）：吞错聚合账——每处「还原失败」记一条，载入完成时交调用方
  // （⛔ 全静默旧形：真源字段丢失＝「看着对其实丢」，R168 载入版病理）。
  const losses: LoadLoss[] = [];
  const lossMeta = (c: any): { id?: string; type?: string } => ({
    id: c?.id != null ? String(c.id) : undefined,
    type: c?.type != null ? String(c.type) : undefined,
  });
  const setTracked = (cell: any, field: string, v: unknown, c: any) => {
    try { cell.set(field, v); } catch (e) {
      losses.push({ kind: 'cell', field, ...lossMeta(c), error: e instanceof Error ? e.message : String(e) });
    }
  };
  const applyMirrorTracked = (cell: any, c: any) => {
    try { applyMirror(cell, paper); } catch (e) {
      losses.push({ kind: 'cell', field: 'mirror-apply', ...lossMeta(c), error: e instanceof Error ? e.message : String(e) });
    }
  };
  const cellMap = new Map<string, any>();
  for (const c of saved.cells || []) {
    // 兼容旧格式：有 source+target 的是 wire，跳过
    if (c.isLink || (c.source && c.target && c.source.id && c.target.id)) continue;
    const pos = c.position || { x: 50, y: 50 };
    const px = (pos.x || 50) + dx;
    const py = (pos.y || 50) + dy;
    const cid = mapId(c.id);
    if (c.type === 'Subcircuit') {
      // R39 绑定加载 → R100 调整优先级：**按 celltype 解析部件定义优先**（文件级
      // partBindings 最高 → 文件夹作用域打分），解析不到再退回内嵌快照（旧档/部件
      // 已删）。这样「绑定...」改绑后重开文件即生效（与编译模式 moduleBindings 同语义），
      // 部件文件的原地编辑也能随重开落到实例上。
      const defCells = c.celltype ? resolveDefCells(String(c.celltype), scope) : null;
      // R468：faithful（undo/redo）＝快照真相优先（内部 id 不漂移——见 options 注释）；
      // 开档路径照旧定义优先（R39/R100 改绑即生效语义不动）。
      const innerSrc = faithful
        ? (c.subcircuitGraph || c.graph || (defCells?.cells?.length ? defCells : null))
        : ((defCells?.cells?.length ? defCells : null) || c.subcircuitGraph || c.graph);
      const GraphCtor2 = Graph;
      const inner = innerSrc
        ? buildInnerGraph(digitaljs, GraphCtor2, innerSrc, paper.model._display3vl)
        : (() => { const g = new GraphCtor2(); g._display3vl = paper.model._display3vl; g._warnings = 0; g.set('subcircuit', true); return g; })();
      const subArgs: any = {
        type: 'Subcircuit',
        graph: inner,
        subcircuitGraph: serializeGraphCells(inner),
        celltype: c.celltype || '',
        position: { x: px, y: py },
      };
      if (cid) subArgs.id = cid;
      // C3（R517·faithful 缺角一）：外壳行字段还原——本分支原先只补 angle 即 continue，
      // label/mirror/order/applyMirror 全没走 ⇒ (a) 存盘重开镜像丢失；(b) undo 快照逐字节
      // 含 mirror、重建后 serialize 缺它 ⇒ commit 比对判漂移 ⇒ 幽灵入栈＋截 redo（r18[8]
      // 同症状）。mirror 在 CTOR_PARAM_KEYS 但手拼 subArgs 不经 ctorParams——显式带出
      // （pasteClipboard 同款形状）。
      const subExtra = ctorParams(c);
      if (subExtra.mirror) subArgs.mirror = subExtra.mirror;
      const sub = new digitaljs.cells.Subcircuit(subArgs);
      paper.model.addCell(sub);
      // F9：外壳行字段还原失败记账（旧形 `catch {}` 全静默）
      if (c.angle) setTracked(sub, 'angle', c.angle, c);
      if (c.label != null) setTracked(sub, 'label', c.label, c);
      if (c.order != null) setTracked(sub, 'order', c.order, c);
      // R541·C7（18 号档）：z 序还原——serialize 带 z，这里不还原＝置顶/置底重开即回潮。
      if (c.z != null) setTracked(sub, 'z', c.z, c);
      if (cid) cellMap.set(cid, sub);
      // 镜像重挂（下方通用路径 migrateMirror+applyMirror 同款）：构造期带 mirror，
      // 锚点/attrs/图形体的落地靠 applyMirror；旧档屏幕语义迁移需要 angle 已 set（上面先设）。
      const subMirrored = migrateMirror(c, sub, losses);
      if (subMirrored) applyMirrorTracked(sub, c);
      continue;
    }
    // 构造期参数按 deviceParams 的清单整体传入：这些字段 digitaljs 在
    // initialize()/构造期读走，事后 set 会被列进「不支持运行时修改」。
    const cellExtra: Record<string, any> = ctorParams(c);
    // C4（R517·faithful 缺角二）：Annotation 的 instance attrs/size 显式带回
    // （pasteClipboard 同款）——serialize 白名单带全量 attrs，而 attrs 不在
    // CTOR_PARAM_KEYS ⇒ 重建后 instance attrs 只剩 {label:{text}}，undo/redo 快照
    // 逐字节比对判漂移 ⇒ 幽灵入栈＋redo 截断（视觉无差——noteBg 有类级兜底——
    // 所以只咬撤销历史，静默）。Annotation 在 NATIVE_SIZE_TYPES ⇒ spawnCell 的
    // 通用 60×32 不会钳掉这里的 size。
    if (c.type === 'Annotation') {
      if (c.attrs) cellExtra.attrs = c.attrs;
      if (c.size) cellExtra.size = c.size;
    }
    // 注释文字**不走 attrs**：Gate.initialize 的 bindAttrToProp('label/text','label')
    // 会拿 this.get('label')（构造期 undefined）覆写 attrs——构造 attrs 里带的文字
    // 当场被冲掉（r121 诊断探针3）。主人在 label prop，:124 的 cell.set('label', c.label)
    // 经 change:label 自动同步回 attrs。
    if (c.type === 'Memory' && c.memdataInit) {
      // digitaljs 的 Memory.prepare() 只认构造属性 memdata（Mem3vl.fromJSON）——
      // 只带 memdataInit 的话 memdata 全 x 初始化，组合读（rdports 无 clock_polarity）
      // 永远读出 x（R28 根因）。memdataInit 快照字段保留给 serializePaper/内存编辑器。
      cellExtra.memdata = c.memdataInit;
      cellExtra.memdataInit = c.memdataInit; // restoreMemoryData 回写用
    }
    const cell = spawnCell(c.type, px, py, cid, cellExtra);
    if (cell) {
      // 端口自管理类：bits 由构造参数（groups/slice/rdports）或类型本身决定，事后 set('bits')
      // 会触发 change:bits 重建端口（如 Display7 8位→1位），连线随之位宽 warning，
      // 而 digitaljs 在 warning 时会 stop 整个引擎（R28 根因链最后一环）
      const portManaged = ['Display7', 'Memory', 'BusGroup', 'BusUngroup', 'BusSlice'].includes(c.type);
      // F9：全部字段还原失败记账（真源字段 celltype/net/bits 的丢失＝表解/审计/位宽
      // 断链的静默病根——「看着对其实丢」；视觉小件一并记，明细在调用方手里分级）。
      if (c.bits != null && !portManaged) setTracked(cell, 'bits', c.bits, c);
      if (c.net != null) setTracked(cell, 'net', c.net, c);
      if (c.label != null) setTracked(cell, 'label', c.label, c);
      if (c.celltype != null) setTracked(cell, 'celltype', c.celltype, c);
      if (c.propagation != null) setTracked(cell, 'propagation', c.propagation, c);
      if (c.size) setTracked(cell, 'size', c.size, c);
      if (c.angle) setTracked(cell, 'angle', c.angle, c);
      if (c.initial != null) setTracked(cell, 'initial', c.initial, c);
      if (c.order != null) setTracked(cell, 'order', c.order, c);
      // R541·C7（18 号档）：z 序还原——与 Subcircuit 分支同格（serialize 带 z）。
      if (c.z != null) setTracked(cell, 'z', c.z, c);
      // 注释「用户手动拉过尺寸」标记（见 sandboxSerialize 同侧注释）：丢了它，重开后
      // 一提交文字就会把用户拉好的盒子重新贴小。
      if (c.noteUserSized) setTracked(cell, 'noteUserSized', true, c);
      if (Number(c.noteFontScale) > 0) setTracked(cell, 'noteFontScale', Number(c.noteFontScale), c);
      cellMap.set(cid ?? cell.id, cell);
      // 镜像翻转（R99→R100 模型级镜像）：mirror 在构造期名单里（ctorParams 已带上），
      // 但锚点/attrs/图形体的落地要靠 applyMirror 重挂——这里必须调，否则存盘重开镜像消失。
      // paper 传下去做 body 内文本的字形回正。
      const mirrored = migrateMirror(c, cell, losses);
      if (mirrored) applyMirrorTracked(cell, c);
    }
  }
  for (const c of saved.cells || []) {
    // 兼容旧格式：isLink 标记缺失但有 source+target 的也当 wire 处理
    const isWire = c.isLink || (c.source && c.target && c.source.id && c.target.id);
    if (!isWire) continue;
    try {
      const srcCell = cellMap.get(mapId(c.source?.id));
      const tgtCell = cellMap.get(mapId(c.target?.id));
      if (!srcCell || !tgtCell) continue;
      const srcPort = c.source?.port;
      const tgtPort = c.target?.port;
      const linkArgs: any = {
        source: { id: srcCell.id, port: srcPort },
        target: { id: tgtCell.id, port: tgtPort },
        signal: 'x',
        // 线宽跟住源端口（否则多位信号在恢复的连线上被截坏）
        bits: (() => { const b = srcCell.getPort?.(srcPort)?.bits; if (typeof b === 'number') return b; const n = Number(b?.in ?? b?.out ?? b); return Number.isFinite(n) && n > 0 ? n : 1; })(),
        netname: c.netname || `N${++wireCountRef.current}`,
      };
      // R468（r18[8]）：faithful（undo/redo）还原外层线 id——否则每次 undo 重建都给线发
      // fresh GUID，serializePaper 与栈顶漂移 ⇒ undo 的 commit 推新栈 ⇒ redo 丢。
      // 非 faithful 路径（粘贴/示例插入）照旧发新 id（跨画布 id 冲突防住）。
      if (faithful && c.id) linkArgs.id = mapId(c.id);
      if (c.vertices) linkArgs.vertices = c.vertices;
      // R541·C7（18 号档）：连线 z 序同还原（joint 的 Wire 也是带 z 的 cell）。
      if (c.z != null) linkArgs.z = c.z;
      const link = new digitaljs.cells.Wire(linkArgs);
      paper.model.addCell(link);
    } catch (e) {
      // F9：连线构造失败记账（旧形 `/* skip broken link */` 全静默＝画布少线无因可查）。
      losses.push({ kind: 'wire', field: 'link', ...lossMeta(c), error: e instanceof Error ? e.message : String(e) });
    }
  }
  // F9：载入完成一次性聚合上报（无丢 ⛔ 回调——「正常路径零噪音」同款纪律）。
  if (losses.length && opts.onLoss) opts.onLoss(losses);
}
