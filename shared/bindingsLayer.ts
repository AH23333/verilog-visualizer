// ============================================================================
// 目录级绑定表的**判据层**（R167b＝§4#19/#20 的那把刀）：纯字符串进、纯字符串出，⛔ 依赖 vscode。
//
// 为什么要单独一颗文件：这套规则原本只住在 `extension/src/sandboxFiles.ts` 里，
// 而桌面壳（Rust）也要写同一张 `.verilogviz.json`。Rust⛔ 吃 TS（没有共享编译器），
// 于是它只能自己再写一份——现读到的形状是**两份不一样的规则**：
//  · 写侧：扩展壳只覆写**本文档**的条目（v0.4，协议 §5），Rust 拿 `obj["bindings"] = incoming` 整段替换
//    ⇒ 本仓真夹具里 `test_files/alu_top/.verilogviz.json` 10 条住 6 颗宿主档，桌面一次放置顶掉 5 条别档；
//  · 读侧：扩展壳把各层值按**那一层目录**折回根相对（`resolveLayerValue`），Rust 照原文合并
//    ⇒ 跨层写法（`../shared/x.djs`）在桌面解不到。
// 搬进这里之后，TS 侧⛔ 再各写一份（`sandboxFiles` 改为 re-export＋调用这两颗纯函数），
// Rust 侧照本文件写镜像，两壳由**同一份 `shared/bindingsFixtures.json`** 成对判（vitest 与 cargo 各吃一次）。
//
// ⚠ 一颗约定要先说死：表里的 value 与 `宿主::实例` 前缀键里的宿主段，**都相对"那张表所在目录"**书写；
//   只有交回调用方（webview / agent）的那份才是根相对。两侧混一次就得到一张"看起来对、解不开"的表。
// ============================================================================

export type BindingMap = Record<string, string>;

/** 分隔符与前缀键的接缝（`::` 是协议 §5 的正本形状，⛔ 在这里换字）。 */
const PREFIX_SEP = '::';

/**
 * 部件文件路径归一（R137）：
 *  - `fsm_controller.djs.djs`（test_files/.verilogviz.json 实证的写入侧残留）⇒ 剥重复 `.djs` 只留一条；
 *  - 无任何扩展 ⇒ 补 `.djs`（沙盒部件主形）；
 *  - **已有别的扩展（.v/.gate/.json）⇒ 原样保留**⛔ 再套 `.djs` 尾
 *    （`.v` 闭包部件被归成 `adder.v.djs`＝resolvePartRef 永久解不到＝"绑了没反应"）。
 * 空串/纯斜杠原样交回（调用方据此判"这颗没值"）。
 */
export function normalizePartName(part: string): string {
  const segs = String(part || '').split('/').filter(Boolean);
  if (!segs.length) return part;
  let last = segs[segs.length - 1].replace(/(\.djs)+$/i, '.djs');
  if (!/\.[a-z0-9]+$/i.test(last)) last = `${last}.djs`;
  segs[segs.length - 1] = last;
  return segs.join('/');
}

/** 本层目录 + 可能含 `../` 的相对值 → **根相对**（读侧折算的唯一一把尺）。 */
export function resolveLayerValue(dir: string, value: string): string {
  const segs = (dir ? `${dir}/` : '').split('/').concat(value.split('/')).filter(Boolean);
  const out: string[] = [];
  for (const s of segs) {
    if (s === '.') continue;
    else if (s === '..') out.pop();
    else out.push(s);
  }
  return out.join('/');
}

/** 根相对 → 相对 `dir` 那一层（`../sub/x.djs` 形态；链解析侧按层回折，两端必须是同一把尺）。 */
export function relFrom(dir: string, rootRelPath: string): string {
  const dsegs = dir.split('/').filter(Boolean);
  const fsegs = rootRelPath.split('/').filter(Boolean);
  let i = 0;
  while (i < dsegs.length && i < fsegs.length - 1 && dsegs[i] === fsegs[i]) i++;
  const ups = dsegs.length - i;
  return [...Array(ups).fill('..'), ...fsegs.slice(i)].join('/');
}

/** 目录链（文档目录 → … → 根），如 `'a/b/x.djs'` ⇒ `['a/b','a','']`。读侧从根往本层覆盖。 */
export function dirChain(relName: string): string[] {
  const dir = relName.includes('/') ? relName.slice(0, relName.lastIndexOf('/')) : '';
  const out: string[] = [];
  let cur = dir;
  while (cur) {
    out.push(cur);
    const cut = cur.lastIndexOf('/');
    cur = cut >= 0 ? cur.slice(0, cut) : '';
  }
  out.push('');
  return out;
}

/** 一颗前缀键拆成 `[宿主段, 实例名]`；裸键的宿主段是 `''`（＝对整棵子树生效的全局项）。 */
export function splitBindingKey(key: string): [string, string] {
  const cut = key.lastIndexOf(PREFIX_SEP);
  return cut < 0 ? ['', key] : [key.slice(0, cut), key.slice(cut + PREFIX_SEP.length)];
}

/** 宿主段＋实例名拼回键（裸宿主段＝裸键）。 */
export function joinBindingKey(host: string, inst: string): string {
  return host ? `${host}${PREFIX_SEP}${inst}` : inst;
}

/**
 * 根相对部件名 → 写进**本层那张表**的值（一颗主人；`docLayerWrite` 与 `setBindingInDir` 都吃它）。
 * 同目录下的档剥掉目录前缀（读侧 `resolveLayerValue` 会把它拼回），跨层／跨目录走 `../` 形态。
 * ⚠ 入参必须是**已归一**（`normalizePartName` 走过）的根相对名——这里⛔ 再归一，两次归一是两种语义。
 */
export function layerValue(dir: string, fullRootRel: string): string {
  return dir && fullRootRel.startsWith(`${dir}/`) ? fullRootRel.slice(dir.length + 1) : relFrom(dir, fullRootRel);
}

/** 画布交回的一颗实解真相：`(宿主文档, 实例名, 命中的部件文件)`，三者都是根相对名（宿主/部件）或实例标签。 */
export interface BindingHit { ctx: string; name: string; file: string; }

/** H2（账本卷七十九）：hit 三键的裸串帽——与 search.query 的 512 同数同单位（UTF-16 码元；Rust 镜像按 `encode_utf16().count()` 对齐——按字节计会把 CJK 名误杀）。 */
export const HIT_STRING_CAP = 512;

/** `shapeHit` 的拒单脸：field＝哪颗键错、face＝哪条规则咬住、why＝两壳逐字同串的那句人话。 */
export interface HitShapeRejection { field: 'hit' | 'ctx' | 'name' | 'file'; face: 'type' | 'cap' | 'blank' | 'sep'; why: string }

/**
 * H2（账本卷七十九）：`hits` 单颗的形状判据（`compile.completeBindings`／doc:completeBindings 共用；
 * Rust 镜像＝`protocol.rs shape_hit`，由 `shared/bindingsFixtures.json` 的 hitShape 族两壳成对判）。
 * 旧形红脸：数字 ctx 被 `String()` 消毒成 "42" ⇒ 幽灵键 `42::adder` 真落表；name 含 `::` ⇒ 三段键
 * （读侧 `splitBindingKey` 只剥最后一颗 ⇒ 宿主段永错）。规则：
 *  - ① 整颗必须是 plain object（⛔ 数字/数组/字符串——字面文本消毒＝幽灵键族）；
 *  - ② ctx/name/file 只许 string/缺席/null（缺席/null 折成空串）；
 *  - ③ 每串 ≤ `HIT_STRING_CAP` 码元；
 *  - ④ name trim 非空（空键＝惰性垃圾）＋ ⛔ 含 `::`（H3：前缀键由表内部拼，⛔ 从 hit 带进来）。
 * 路径形状（绝对/穿越/盘符）**不在这颗**——非空 ctx/file 由调用方过各壳既有配对主人
 * （扩展 `sanitizeRel`／桌面 `api_rel`，pathFixtures 成对），⛔ 在这里写第三份。
 */
export function shapeHit(raw: unknown): { ok: true; hit: BindingHit } | { ok: false; reject: HitShapeRejection } {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reject: { field: 'hit', face: 'type', why: '不是对象（数字/数组/字符串那族）——每颗得是 {ctx,name,file} 的对象' } };
  }
  const o = raw as Record<string, unknown>;
  const vals: string[] = [];
  for (const f of ['ctx', 'name', 'file'] as const) {
    const v = o[f];
    if (v === undefined || v === null) { vals.push(''); continue; }
    if (typeof v !== 'string') {
      return { ok: false, reject: { field: f, face: 'type', why: `的 ${f} 给了但不是字符串（消毒成字面文本＝幽灵键族）` } };
    }
    if (v.length > HIT_STRING_CAP) {
      return { ok: false, reject: { field: f, face: 'cap', why: `的 ${f} 长 ${v.length} 码元超帽 ${HIT_STRING_CAP}（与 search.query 同数同单位）` } };
    }
    vals.push(v);
  }
  const name = vals[1];
  if (!name.trim()) {
    return { ok: false, reject: { field: 'name', face: 'blank', why: '的 name 空串/全空白——实例名是绑定键的另一半（收空键＝往表里塞惰性垃圾）' } };
  }
  if (name.includes(PREFIX_SEP)) {
    return { ok: false, reject: { field: 'name', face: 'sep', why: '的 name 含 `::`——前缀键由表内部拼、不会从命中的键带进来（读侧只剥最后一层 ⇒ 宿主段会一直错）' } };
  }
  return { ok: true, hit: { ctx: vals[0], name, file: vals[2] } };
}

/**
 * H2（账本卷七十九）：整份 `hits` 的逐颗闸——`shapeHit`（形状）＋非空 ctx/file 的路径形状
 * （`relOk`＝各壳既有配对主人：扩展 `sanitizeRel`／桌面 `api_rel`；拒句用中性说法＝两壳 ruler
 * 文本差在坏值这脸上说不得）。回 `null`＝全过；回短语＝「hits 第 N 颗…」（不带拒单脸——
 * 调用方各接各的脸：mcp 线＝ToolError/BAD_ARGS，doc 线＝editRefused/badHits）。
 * 坏一颗＝整枪拒（⛔ 静默跳过＝把调用方的清单哑掉一半还回 ok）。Rust 镜像＝`protocol.rs hits_shape_error`。
 */
export function hitsShapeError(hits: readonly unknown[], relOk: (s: string) => boolean): string | null {
  for (let i = 0; i < hits.length; i++) {
    const r = shapeHit(hits[i]);
    if (!r.ok) return `hits 第 ${i + 1} 颗${r.reject.why}`;
    for (const f of ['ctx', 'file'] as const) {
      if (r.hit[f] && !relOk(r.hit[f])) return `hits 第 ${i + 1} 颗的 ${f} 不是工程内相对名（绝对/穿越/盘符那族）`;
    }
  }
  return null;
}

/**
 * 「写全配置」的落表计划（R169＝把 `completeFromHits` 的判断搬进判据层，桌面壳照本函数写镜像）。
 * 规则（与协议 §5 v0.4 同一条尺）：
 *  - `ctx` 为空＝本文档（画布顶层实例不带宿主段）；
 *  - **该宿主链上已精控或已录入**（`recorded` 说"有"）⇒ ⛔ 覆写用户手写过的那条，跳过；
 *  - 同一实例名在**同一宿主**里只记一次（多命中同宿主＝一条），不同宿主各记一条；
 *  - 一律产 `宿主::实例` 前缀键（裸键＝整表级全局规则，会把编译/沙盒两域同名实例无声顶掉）；
 *  - 键的宿主段与值都按**本层目录**相对化（读侧 `layerFold` 按层折回根相对）；
 *  - 命中⛔ 带部件文件 ⇒ 跳过这一条：`file` 为空＝画布当下解不出，⛔ 写成空值落表（读侧的空值是"点名取消远层那条"）。
 *    这颗不是防御性校验——`compile.completeBindings` 的 `hits` 是 agent 可以直接喂的实参（外部边界）。
 * `docRel`＝本文档根相对名；`recorded(ctx, inst)` 由调用方按 ctx 的折叠视图回答（⛔ 在这里读盘）。
 */
export function completePlan(docRel: string, hits: BindingHit[], recorded: (ctx: string, inst: string) => boolean): Array<{ key: string; value: string }> {
  const dir = docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : '';
  const byName = new Map<string, Array<{ ctx: string; value: string }>>();
  for (const h of hits || []) {
    const ctx = h.ctx === '' ? docRel : h.ctx;
    if (recorded(ctx, h.name)) continue;
    const full = normalizePartName(h.file);
    if (!full) continue;                                   // 命中⛔ 带文件＝现在解不出，⛔ 写成空值（读侧空值＝取消远层那条）
    const list = byName.get(h.name) || [];
    if (!list.some((x) => x.ctx === ctx)) list.push({ ctx, value: layerValue(dir, full) });
    byName.set(h.name, list);
  }
  const out: Array<{ key: string; value: string }> = [];
  for (const [name, list] of byName) {
    for (const x of list) out.push({ key: joinBindingKey(relFrom(dir, x.ctx), name), value: x.value });
  }
  return out;
}

/**
 * 写一侧的判据（v0.4／协议 §5）：**只覆写本文档的条目**，别的颗一颗不碰。
 * 入站 map＝画布手里的**折叠视图**（根相对宿主段的前缀键＋裸键），因此必须裁：
 *  - 别档前缀键⛔ 落本表（修前画布一次放置把整张折叠表原样拍回目录＝两域内容互拍的污染主源）；
 *  - 本档条目一律落成 `本层宿主::实例`，值按本层相对（`../` 跨层照写）；
 *  - 值为空＝**忽略这一条**（⛔ 当"点名要删"）：删一颗绑定走 `setBindingInDir(null)` 那条明确的路，
 *    折叠视图里夹带的空值只是画布当下解不出实现，拿它删表＝把"暂时不知道"写成"用户不要了"（与扩展壳既有行为逐字一致）；
 *  - 未被本档涉及的条目（含裸键与别档前缀键）原样留着。
 * `docRel`＝那颗文档的**根相对**名；空串＝无名文档，调用方⛔ 走到这里（写表没资格）。
 */
export function docLayerWrite(existing: BindingMap, docRel: string, incoming: BindingMap): BindingMap {
  const dir = docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : '';
  const base = relFrom(dir, docRel);                       // 宿主段＝文档相对本层
  const next: BindingMap = {};
  const wanted = new Map<string, string>();                // 实例名 → 根相对部件名
  for (const [k, v] of Object.entries(incoming || {})) {
    if (!k) continue;
    const full = normalizePartName(String(v || ''));
    if (!full) continue;                                   // 空值＝忽略（⛔ 删，⛔ 写空串）
    const [host] = splitBindingKey(k);
    if (host && host !== docRel) continue;                 // 折叠视图里的过路客（别档条目）
    wanted.set(splitBindingKey(k)[1], full);
  }
  for (const [k, v] of Object.entries(existing || {})) {
    const [host, inst] = splitBindingKey(k);
    if (host === base && wanted.has(inst)) continue;       // 只顶被重写的本档条目
    next[k] = String(v);
  }
  for (const [inst, full] of wanted) {
    next[joinBindingKey(base, inst)] = layerValue(dir, full);
  }
  return next;
}

/**
 * 读一侧的判据：把**某一层**表的内容折成根相对视图（近层覆盖由调用方按链顺序叠）。
 * 与 `docLayerWrite` 是同一把尺的两半：写时按层相对，读时按层折回。
 */
export function layerFold(merged: BindingMap, dir: string, layer: BindingMap): BindingMap {
  const out: BindingMap = { ...merged };
  for (const [k, v] of Object.entries(layer || {})) {
    const val = normalizePartName(String(v || ''));
    const [host, inst] = splitBindingKey(k);
    const outKey = host ? joinBindingKey(resolveLayerValue(dir, normalizePartName(host)), inst) : k;
    if (!val) { delete out[outKey]; continue; }            // 本层写空值＝在点名取消远层那条
    out[outKey] = resolveLayerValue(dir, val);
  }
  return out;
}

/**
 * C1（卷八十）：大小写歧义告警的唯一判据（两壳各吃这颗的镜像，成对判＝夹具 caseClash 族）。
 * 答"after 里**新增**的键中，有哪颗与旧表某颗同位异体（lowercase 后相等、字面不等）"，
 * 回 `[[旧键, 新键], ...]`。Windows/macOS 文件系统不吃大小写：`parts/A.djs` 与 `parts/a.djs`
 * 两键解到同一真档，链折叠却把它们当两颗独立条目（近层互顶、L4 轨迹各说各话）。
 * 这颗⛔ 裁决——裁决住调用方：**warn 上账、⛔ 拒写、⛔ 自动折叠**（Linux 上那两颗是真实双档，
 * 收编会毁真数据）。before 自身已含同位双形（历史种下）时，撞进那颗的新键也点名（旧键位记空串＝"旧表里那颗说不准是谁"）。
 */
export function findCaseClashes(before: BindingMap, after: BindingMap): Array<[string, string]> {
  const low = new Map<string, string | ''>();              // 小写形 ⇒ 原字面；''＝旧表内已双形
  for (const k of Object.keys(before || {})) {
    const l = k.toLowerCase();
    if (!low.has(l)) low.set(l, k);
    else if (low.get(l) !== k) low.set(l, '');
  }
  const out: Array<[string, string]> = [];
  for (const k of Object.keys(after || {})) {
    if (before && Object.prototype.hasOwnProperty.call(before, k)) continue;   // 同字重写＝顶值，不算新增歧义
    const hit = low.get(k.toLowerCase());
    if (hit === undefined) continue;
    out.push([hit, k]);
  }
  return out;
}

/**
 * M1（卷八十）：`.verilogviz.json` 落盘文面的**顶层键序**唯一主人——两壳此前各写一份
 * （扩展壳＝插入序殿后、桌面＝serde BTreeMap 字母序殿后），custom 顶层键（$schema 之外用户/工具自加的）
 * 在两壳各排各的＝同表两脸，旧注释那句"碰到那天再评"由 caseClash 夹具族同批兑现：**字母序定形**。
 * 规则（`tableOrder` 族夹具逐案成对判，Rust 镜像＝`protocol.rs::table_text_key_order`）：
 *  HEAD 四键按惯序在前（在场才列）→ `circuits`（**缺席也补**——显式取消表的空是一句真话）
 *  → `bindings`（同）→ 其余键**字母序**殿后（localeCompare⛔ 用——正字法随 locale 漂，取码点序）。
 */
export function tableTextKeyOrder(keys: string[]): string[] {
  const set = new Set(keys);
  const head = ['$schema', 'schemaVersion', 'kind', 'meta'].filter((h) => set.has(h));
  const fixed = new Set([...head, 'circuits', 'bindings']);
  const rest = [...set].filter((k) => !fixed.has(k)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return [...head, 'circuits', 'bindings', ...rest];
}
