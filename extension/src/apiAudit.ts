// ============================================================================
// API 审计通道（CONFIG_PROTOCOL §9.5）
// 每次过闸的工具调用一行 JSONL：{ts, traceId, tool, ref, subject, verdict, ms, argsDigest, configHash}
//   verdict 七值：auto/approved/denied/error/surface-denied/not-registered/not-granted（闸③档案拒）
//   落 `.vv/audit/trace-YYYY-MM-DD.jsonl`（日期串＝本地日＝用户的今天，R374 起与桌面壳同语义——此前两壳都写 UTC 日，0-8 点「今天的账」不存在；.gitignore 的 audit/ 规则保它不入库）。
// 反超前铁律：工程未 initProject（无 .vv/）＝通道静默；dirState 只判一次，开户须重启窗口（工程开户是大事）。
// 写策略：内存缓冲 + 批量整写日文件（workspace.fs 无 append）——30 行/5 秒即刷；日文件滚动上限 500 行。
// argsDigest：⛔ 进原参（整段电路 json 可能大且涉密）——只记键名清单+类型/字节数形状，尾部挂总字节标注。
// configHash：生效 API 契约（规范化排序后 sha256）——回答「这次调用看到的规则是哪份」。
// ============================================================================
import * as vscode from 'vscode';
import * as crypto from 'crypto';
import { projectRoot } from './dispatch';
import { loadApiContract } from './apiSurface';
import {
  auditMacKeyPath, canonicalAudit, lastSignedMacOfText, sealMarkerMac,
  signLineMac, verifyDayText, SEAL_MARKER_REL,
  type VerifyIntegrity,
} from './auditMac';   // RT-08⑤／移交④：两壳同签同验（签法主人＝桌面 audit.rs 逐字对齐件）
import { utf8Bytes } from '../../shared/utf8Len';   // R238／#170：那颗 `B` 的单位主人（R221 就地补上第三份抄本收口）

/** verdict 的名册（一颗主人）：类型由它导出，文档/自检想列 verdict 都读这一份——⛔ 抄第二遍。 */

/** R374／#202：审计档名日期＝**本地**日（用户的今天）——唯一主人（写端与测试共用，⛔ 再散 slice(0,10)）。 */
export function auditDay(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const AUDIT_VERDICTS = ['auto', 'approved', 'denied', 'error', 'surface-denied', 'not-registered', 'not-granted'] as const;
export type AuditVerdict = typeof AUDIT_VERDICTS[number];
export interface AuditLine {
  ts: string; traceId: string; tool: string | null; ref: string; subject: string;
  /** 从哪一端点进来（rpc／ui／mcp／cli）——⚠ 与 `subject` 分两颗是 R154 定的：
   *  `subject` 永远是**身份**（grants 按它放行），`channel` 才是**通道**。
   *  修前那颗 `subject` 在 RPC 路径上被写成 `"rpc"`（通道），而授权检查却按 `"ui"`（身份）算——
   *  同一个字段两处各说各话，agent 拿审计账反推"谁能调用"必然推错。 */
  channel: string;
  verdict: AuditVerdict; ms: number; argsDigest: string; note?: string; configHash: string;
  /** RT-08⑤：MAC 链第 11 颗字段（HMAC-SHA256(key, prev_mac‖canonical) 前 16 hex——doFlush 整写时挂；
   *  钥匙缺＝缺席（unsigned 降级在案）；字段名册两壳对账〔tauriMirror ①-f——mac 进册先在扩展壳红
   *  ＝合同信号，桌面 audit.rs L70 注在案〕）。 */
  mac?: string;
}
// 台账 §四十：缓冲与「开户判定」都按**工程根**分账（键＝fsPath——toolRegistry outsideSessionRoot／
//  sealedRoots 同款房规）——换根后 A 的账 ⛔ 错档进 B（写面），读面合并也 ⛔ 并到别根的行。
const pendingByRoot = new Map<string, string[]>();
const dirStateByRoot = new Map<string, Promise<boolean>>();
function pendingFor(rootKey: string): string[] {
  let p = pendingByRoot.get(rootKey);
  if (!p) { p = []; pendingByRoot.set(rootKey, p); }
  return p;
}
let timer: ReturnType<typeof setTimeout> | undefined;

/** 缓冲行的只读副本（2026-11-08 深测续扫）：`sys.readAudit`/`describeTool` 的「最近」视图合并用——
 *  行还没落盘（30 行/5s 才自然落）⛔ 等于没发生：agent 刚打完一枪读账看不到自己那枪＝「调用没留账」
 *  的假信号。⛔ 写口（写面合并＝read 工具带副作用，幂等只读的契约会破）。
 *  §四十：按**根**取（⛔ 全根并账——读面合并射程只及本根）。 */
export function pendingAuditLines(rootKey: string): readonly string[] { return pendingFor(rootKey); }

function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}
/** 未开户（无 .vv/）一律静默——判定结果进程内**按根**缓存（工程 init 后需重启窗口才开账，属刻意保守）。 */
function vvReadyRoot(root: vscode.Uri): Promise<boolean> {
  const key = root.fsPath;
  let st = dirStateByRoot.get(key);
  if (!st) {
    st = then(vscode.workspace.fs.stat(vscode.Uri.joinPath(root, '.vv'))).then(() => true, () => false);
    dirStateByRoot.set(key, st);
  }
  return st;
}
export function __resetAuditForTest(): void {
  dirStateByRoot.clear(); pendingByRoot.clear(); if (timer) clearTimeout(timer); timer = undefined;
  lost = 0; lastError = null; writing = Promise.resolve(0);
  macKeyCache = undefined; macKeyWarned = false; sealedRoots.clear();   // RT-08⑤：MAC 链三账同清（钥匙/封档台账）
}

function configHash(): string {
  const c = loadApiContract();
  const canon = {
    apiVersion: c.apiVersion, surfacesGlobal: c.surfacesGlobal,
    tools: Object.fromEntries(Object.entries(c.tools).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, t]) => [k, { surfaces: t.surfaces, perm: t.perm, sideEffects: t.sideEffects, requiresApproval: !!t.requiresApproval }])),
  };
  // 整账≤几 KB，sha256 每调重算（几十µs）；⛔ 用长度位做变更哨兵——恒等于定值，恰在合同热更新时骗过账本
  return crypto.createHash('sha256').update(JSON.stringify(canon)).digest('hex');
}
/** 脱敏摘要：只记「形状」不记「值」——键名+类型+字节数（⛔ 电路 json 一字符都不落账本）。
 *  ⚠ R218／#131：旧版最后一支 `return \`${typeof v}(${String(v).slice(0, 24)})\`` 把**非字符串标量**的
 *  原值写进账（`number(1234567)`／`boolean(true)`），而同一颗函数对字符串与对象都只记形状＝口径自相矛盾。
 *  现在**所有**类型一律形状：`number(7位)`／`bigint(12位)`／`boolean(true 那一颗仍不落值)`／`null`／`undefined`。 */
export function digestOf(args: unknown): string {
  try {
    // R230／#131 尾：总字节那颗数⛔ 再用"一次整档 stringify"去换——它一抛（BigInt／环状对象：webview 的
    // `postMessage` 走 structured clone，两者都递得到；MCP／JSON 文本递不到），旧形状就把**整行形状**一起
    // 折成 `unreadable`＝账上那行什么都不剩，排障时反而比"只缺一颗字节"更难读。
    // 现在只折量不到的那颗字节（交 `?B` 明说量不到，⛔ 拿估的数冒充），形状逐颗照旧——
    // `shapeOf` 本来就认得 `bigint(Nd)`，"⛔ 记原值"那条底线一动⛔ 动。
    const shapeOf = (v: unknown): string => {
      if (v === null) return 'null';
      if (Array.isArray(v)) return `array[${v.length}]`;
      // R221／#131：那颗 `B` 一直是**谎**——JS `.length` 数的是 UTF-16 单位，而桌面侧 `str:` 数的是字节
      // （`audit.rs::digest_of` 用 `s.len()`）。一遇中文/emoji 两壳那颗数就岔开（`电源.v`：8B ⫦ 4 单位）。
      // 现在按自己标的单位来：真字节数（UTF-8），与桌面侧同一颗数——形状串的**写法**照旧两壳各自（audit.rs 模块头：「串形不钉」）。
      // R238／#170 把这颗量长并进 `shared/utf8Len`（同一句话在全仓只许一颗尺数，⛔ 留第三份 `Buffer.byteLength` 抄本）。
      if (typeof v === 'string') return `string(${utf8Bytes(v)}B)`;
      if (typeof v === 'object') {
        let s: string;
        try { s = JSON.stringify(v) ?? ''; } catch { return 'object(?)'; }
        return `object(${utf8Bytes(s)}B)`;
      }
      if (typeof v === 'number') return Number.isFinite(v) ? `number(${String(Math.abs(v)).length}d)` : 'number(inf/nan)';
      if (typeof v === 'bigint') return `bigint(${v.toString().length}d)`;
      if (typeof v === 'boolean') return 'boolean';
      if (typeof v === 'symbol') return 'symbol';
      return `${typeof v}(?)`;   // 新出现的类型：交回类型名，⛔ 把值带进账
    };
    const o = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : null;
    const shape = o
      ? Object.keys(o).sort().map((k) => `${k}:${shapeOf(o[k])}`).join(',')
      : shapeOf(args);
    // 尾部那颗总字节同样按标签的单位算（R221／#131：与上面 `string(B)` 同一条修正）
    let bytes: string;
    try { bytes = `${utf8Bytes(JSON.stringify(args) ?? '')}B`; } catch { bytes = '?B'; }
    const out = `${shape}|${bytes}`;
    // 总字节标注永远收尾（…NB；量不到＝`?B`，⛔ 静默报一个数）＝断言/排障都先看到规模；形状超长就退化成纯计数（值依旧⛔）
    return out.length <= 260 ? out : `args:${(o ? Object.keys(o).length : 1)}keys|${bytes}`;
  } catch { return 'unreadable'; }
}

/** C8（红队 2026-11-07 穿透⑧）扩展壳这半＋**4da0042 裁断收口同形**：`sys.exec` 的 argsDigest
 *  走**命令指纹**——形状＝`command=str:{UTF-8字节}#sha256:{前12hex};name:{首行首词}`，
 *  与桌面 `mcpserver.rs::exec_command_digest` 裁断收口**同一字形**（撤 head:首80字——
 *  对 `echo SECRET>>…` 那族等于半还原内容〔**全文⛔ 上账**＝裁断本意〕）。
 *  name＝**首行首词**（Rust `lines().next().split_whitespace().next()` 同判：CRLF 剥 \r、
 *  前导空白折叠、多行只取首行——**参数〔可能含密〕不上账**；可溯源走 sha256〔认得出是哪条〕）。
 *  非字符串／缺 command＝null（调用方退回通用 digestOf，⛔ 造一颗空指纹冒充认得出）。 */
export function execCommandDigest(args: unknown): string | null {
  const cmd = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>).command : undefined;
  if (typeof cmd !== 'string') return null;
  const sha = crypto.createHash('sha256').update(cmd, 'utf8').digest('hex').slice(0, 12);
  const firstLine = (cmd.split('\n', 1)[0] ?? '').replace(/\r$/, '');
  const name = firstLine.trim().split(/\s+/, 2)[0] ?? '';
  return `command=str:${utf8Bytes(cmd)}#sha256:${sha};name:${name}`;
}

/** 记账入口（fire-and-forget：dispatch 不 await，写失败⛔ 影响调用结果——账丢了是账的损失）。
 *  `traceId` 由**调用方**（executeTool）发号并回给调用方：调用失败时人拿到的那串就是账上这行的 traceId。
 *  ⛔ 在这里现算——异步落账与抛错两路各取一个随机数＝调用方那串永远查不到自己的行。
 *  交回 enqueue 的 promise（调用方照旧不理＝fire-and-forget 不变；测试/「先落账」族可 await——
 *  ⛔ 把「进 pending 没有」变成竞态谜〔auditMacChain 钉抓的就是它〕）。 */
export function auditToolCall(context: vscode.ExtensionContext, p: { tool?: string; ref: string; subject: string; channel?: string; verdict: AuditVerdict; ms: number; args: unknown; note?: string; traceId?: string; digest?: string }): Promise<void> {
  return enqueueAuditLine(context, p);
}
/** C7（红队 2026-11-07 穿透⑦）扩展壳这半：要「落账先于动作」的调用方（sys.exec 预落行）用这颗——
 *  本壳账走内存缓冲（30 行/5s 才自然落盘），执行体死在半途（如已批 taskkill 掉宿主自己）时缓冲随进程一起没。
 *  这里等这行真进日档再返回；失败仍按审计纪律静默（⛔ 因账问题挡主业）。 */
export async function auditToolCallNow(context: vscode.ExtensionContext, p: { tool?: string; ref: string; subject: string; channel?: string; verdict: AuditVerdict; ms: number; args: unknown; note?: string; traceId?: string; digest?: string }): Promise<void> {
  await enqueueAuditLine(context, p);
  await flushAudit(context);
}
/** 记账那一格（fire-and-forget 与「先落账」两路共用一颗——行形只有这一处可错）。
 *  `front`＝队首插入（seal 账行专用：迁移事件先于缓冲里一切未落行——⇔ 桌面 log_digest 在
 *  写行**之前** ensure_sealed＝seal 行恒落在触发行前头〔两壳同序〕；普通调用 ⛔ 用）。 */
async function enqueueAuditLine(context: vscode.ExtensionContext, p: { tool?: string; ref: string; subject: string; channel?: string; verdict: AuditVerdict; ms: number; args: unknown; note?: string; traceId?: string; digest?: string }, front = false): Promise<void> {
  await enqueueAuditLineFor(projectRoot(context), p, front);
}
/** §四十：账行落**这颗根**的缓冲（⛔ 全根一缸——换根后 A 的行被 B 的 flush 错档写进 B 的日档）。
 *  sealNow 走这颗直给（迁移的那颗根未必是 context 的当前根——seal 账行 ⛔ 错档同族）。 */
async function enqueueAuditLineFor(root: vscode.Uri, p: { tool?: string; ref: string; subject: string; channel?: string; verdict: AuditVerdict; ms: number; args: unknown; note?: string; traceId?: string; digest?: string }, front = false): Promise<void> {
  try {
    if (!await vvReadyRoot(root)) return;
    const line: AuditLine = {
      ts: new Date().toISOString(), traceId: p.traceId || crypto.randomBytes(4).toString('hex'),
      tool: p.tool ?? null, ref: p.ref, subject: p.subject, channel: p.channel ?? p.subject, verdict: p.verdict,
      // note 不截断（2026-11-07 双壳行为差扫查）：桌面 `audit.rs` 的 note 全量进账，本壳旧形截 200——
      // 「工程外：<长路径>」那族（MAX_PATH 260＋前缀）尾巴被截⇒按完整路径 grep 账查不到。note 是设计过的
      // 可读字段（受力路径/工程外标记/审批超时），⛔ 是 args 原值那族（那族由 digestOf 的形状帽管，两壳同账）。
      ms: Math.round(p.ms * 100) / 100, argsDigest: p.digest ?? digestOf(p.args), ...(p.note ? { note: String(p.note) } : {}),
      configHash: configHash(),
    };
    const buf = pendingFor(root.fsPath);
    if (front) buf.unshift(JSON.stringify(line)); else buf.push(JSON.stringify(line));
    if (buf.length >= 30) void flushAudit();
    else if (!timer) timer = setTimeout(() => void flushAudit(), 5000);
  } catch { /* 审计自身炸＝静默，主业优先 */ }
}

/** 通道现状（`sys.selfCheck` 用）。⚠ "读不到账"有四张脸，⛔ 让调用方猜是哪一张：
 *  ① 工程没开户（`.vv/` 不在）② 行还在内存缓冲没落盘 ③ 日文件在但确实零行 ④ **落盘失败/滚动丢了行**。
 *  `ready` 答①、`pending` 答②，③由读侧的 `exists/total` 答，④由 `lost/lastError` 答（R184：旧版这里
 *  只有三张脸，写失败丢整批之后自检照旧报"通道正常、缓冲空"＝把丢了说成没事）。
 *  §四十：两颗数都按**本根**答（⛔ 拿别根的缓冲冒充本根在途）。 */
export async function auditChannelState(context: vscode.ExtensionContext): Promise<{ ready: boolean; pending: number; lost: number; lastError: string | null }> {
  const root = projectRoot(context);
  return { ready: await vvReadyRoot(root), pending: pendingFor(root.fsPath).length, lost, lastError };
}

/** 落盘（日文件整写；测试收口与未来 deactivate 手动催）。返回本轮写出行数。
 *  R184 三处一起修（每一处都是"账丢了而没人说"）：
 *  ①**一颗串行的写者**：日文件是"读全文→push→整写"（workspace.fs ⛔ append），而催落盘有两个触发源
 *    （第 30 行那颗当场催＋5 秒那颗 setTimeout）。两把 in-flight 叠在一起＝A 读到旧全文、B 也读到旧全文、
 *    B 先写、A 后写 ⇒ **B 那批被整写覆盖**，一行都不剩。
 *  ②**写失败＝那批回到缓冲**（旧版先 `pending=[]` 再写，抛了就永久消失，而 `auditChannelState().pending`
 *    那时已经是 0 ⇒ `sys.selfCheck` 报告"通道正常、缓冲空"＝丢完账还说好）。
 *  ③**滚动要上账**：超 500 行旧版静默 `slice(-400)`（100 行凭空蒸发，读侧的 `total` 与"今天真调了几次"
 *    两张脸同一颗数）。现在正文里留一行滚动标记，读者（selfCheck 的 verdict 统计与 denials）按 `ref` 跳过它。 */
let writing: Promise<number> = Promise.resolve(0);
let lost = 0;
let lastError: string | null = null;
export const AUDIT_ROLL_REF = 'audit.roll';

/* ── RT-08⑤／移交④：MAC 链写侧（两壳同签同验——签法本体在 auditMac.ts，这里只接线）────────
 * 钥匙臂（workspace.fs 面〔台架内存盘可 seed 工程外路径〕；每进程一次缓存〔桌面 OnceLock 同形〕）、
 * 迁移封档（首枪落账前——SEALED_ROOTS 同款幂等〔先记名＝迁移里 seal 账行递归回本格当场放行〕）、
 * 签名续链（doFlush 整写时逐行：链头＝档末行 mac，batch 逐行挂 mac＝canonical 字母序紧凑落盘）。 */

/** 钥匙缓存（null＝本进程 unsigned〔warn 一声已报〕；undefined＝还没读过）。 */
let macKeyCache: Buffer | null | undefined;
let macKeyWarned = false;
async function auditMacKey(): Promise<Buffer | null> {
  if (macKeyCache !== undefined) return macKeyCache;
  const p = auditMacKeyPath();
  if (!p) { macKeyCache = null; return null; }
  try {
    const raw = await then(vscode.workspace.fs.readFile(vscode.Uri.file(p)));
    if (raw.byteLength >= 32) { macKeyCache = Buffer.from(raw.subarray(0, 32)); return macKeyCache; }
  } catch { /* 不在/读不出——自造（<32 字节＝坏钥匙同下落） */ }
  const fresh = crypto.randomBytes(32);
  try {
    await then(vscode.workspace.fs.createDirectory(vscode.Uri.file(p.split('/').slice(0, -1).join('/'))));
    await then(vscode.workspace.fs.writeFile(vscode.Uri.file(p), fresh));
    macKeyCache = fresh;
  } catch (e) {
    // R456：旧 warning 宣称「这批行走无签通道」，与现行为相反——那批行现在留缓冲不落盘
    // （见 doFlush 的钥匙缺席臂），所以文案改成「等钥匙恢复再签后落盘」。
    if (!macKeyWarned) { macKeyWarned = true; console.warn(`[vv-audit] MAC 钥匙落盘失败（${p}：${String(e)}）——账行暂存缓冲，等钥匙恢复再签后落盘`); }
    macKeyCache = null;
  }
  return macKeyCache;
}

/** 封档标记验读（⇔ 桌面 `seal_marker_ok`）：档在＋mac 字段＝sealMarkerMac(key) 对得上。
 *  ⛔ 伪造标记开门——mac 只有钥匙持有人写得出；钥匙缺/标记坏/对不上＝false。 */
async function sealMarkerOk(root: vscode.Uri, key: Buffer | null): Promise<boolean> {
  if (!key) return false;
  try {
    const raw = await then(vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, SEAL_MARKER_REL)));
    const v = JSON.parse(new TextDecoder().decode(raw)) as { mac?: unknown };
    return typeof v.mac === 'string' && v.mac === sealMarkerMac(key);
  } catch { return false; }
}

/** 迁移本体（⇔ 桌面 `seal_now`）：现存 trace-*.jsonl 逐颗补签（**已有 mac 的行 prev 照续不重签**；
 * 无签解析行补 mac；解不动的包 {"raw":…} 再签＝证据照留）→ canonical 紧凑写回；封档标记落盘；
 * seal 账行只在真迁过档才落（全新工程＝标记一写就是封档态，首行本身就带签＝无需多说一句）。 */
async function sealNow(root: vscode.Uri, key: Buffer): Promise<void> {
  const dir = vscode.Uri.joinPath(root, '.vv', 'audit');
  let sealedFiles = 0;
  let names: string[] = [];
  try {
    const rd = await then(vscode.workspace.fs.readDirectory(dir));
    names = rd.filter(([n, ty]) => ty === 1 && n.startsWith('trace-') && n.endsWith('.jsonl')).map(([n]) => n);
  } catch { names = []; }
  for (const name of names) {
    const file = vscode.Uri.joinPath(dir, name);
    let raw: string;
    try { raw = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(file))); } catch { continue; }
    let prev = '';
    const out: string[] = [];
    for (const l of raw.split('\n').filter((x) => x.trim() !== '')) {
      let v: Record<string, unknown>;
      try { v = JSON.parse(l) as Record<string, unknown>; } catch { v = { raw: l }; }
      const existing = typeof v.mac === 'string' ? v.mac : null;
      // RT-08⑤ 迁移×滚动交叉（⇔ 桌面 81f39cb 同尺——两壳同病对口修）：滚动标记行是**链重起声明**，
      //  读侧 verifyDayText 对它恒按 prev='' 验、验过把 prev 重置成 chainFrom——迁移补签若不跟着特判，
      //  无签滚动行被按 prev=前行 mac 补签＝**补签完即被读侧冤判 bad**、后续行连锁。
      //  ① 无签滚动行按 prev='' 补签；② 滚动行之后 prev＝chainFrom（无则落该行 mac——读侧同尺）。
      if (v.ref === AUDIT_ROLL_REF) {
        if (existing) prev = typeof v.chainFrom === 'string' ? v.chainFrom : existing;
        else { const m = signLineMac(key, '', v); v.mac = m; prev = typeof v.chainFrom === 'string' ? v.chainFrom : m; }
      } else if (existing) { prev = existing; }
      else { const m = signLineMac(key, prev, v); v.mac = m; prev = m; }
      out.push(canonicalAudit(v));
    }
    if (out.length) {
      try { await then(vscode.workspace.fs.writeFile(file, new TextEncoder().encode(out.join('\n') + '\n'))); sealedFiles += 1; } catch { /* 迁移写失败＝跳过（⛔ 挡主业） */ }
    }
  }
  const marker = { v: 1, at: new Date().toISOString(), files: sealedFiles, mac: sealMarkerMac(key) };
  try {
    await then(vscode.workspace.fs.writeFile(vscode.Uri.joinPath(root, SEAL_MARKER_REL), new TextEncoder().encode(canonicalAudit(marker) + '\n')));
  } catch { /* ⛔ 挡主业 */ }
  if (sealedFiles > 0) {
    // ⇔ 桌面 log_ref 递归当场落：seal 行**队首**入＋**await**（⛔ fire-and-forget——enqueue 的
    //  `await vvReady` 是 microtask，不等它＝doFlush 取 batch 时 seal 行还没进 pending＝慢一批
    //  落到触发行后头〔③ 钉抓的两壳落序分岔〕）。§四十：进**这颗根**的缓冲（⛔ 借 context 当前根错档）。
    await enqueueAuditLineFor(root, {
      tool: 'audit', ref: 'audit.seal', subject: 'desktop', channel: 'host', verdict: 'auto', ms: 0,
      args: { files: sealedFiles }, note: '存量账迁移封档：现存日档补签＋封档标记落盘（RT-08⑤）',
    }, /* front */ true);
  }
}

/** 首枪落账前的迁移闸（⇔ 桌面 `ensure_sealed`——进程内一根一次）：标记验得过＝零事；
 * 没钥匙＝unsigned 降级照旧（在案）。⚠ 先记名再干活＝seal 账行走正常写路递归回本格＝当场放行。
 *  §39③：未开户（无 .vv/）＝通道**静默**——⛔ 在未开户工程造 .vv/audit-seal.json（反超前铁律；
 *  extensionHost 审计臂①-a 抓的就是它）。dirState 按根进程内缓存＝开户须重启窗口（刻意保守在案）。 */
const sealedRoots = new Set<string>();
async function ensureSealedFor(root: vscode.Uri): Promise<void> {
  const rootKey = root.fsPath;
  if (sealedRoots.has(rootKey)) return;
  if (!await vvReadyRoot(root)) return;
  sealedRoots.add(rootKey);
  const key = await auditMacKey();
  if (!key) return;
  if (await sealMarkerOk(root, key)) return;
  await sealNow(root, key);
}

/** 读日档并验签（⇔ 桌面 `mcpserver::read_audit` 同形）：**先迁移封档再读**（⛔ 读旧文再验＝拿
 *  迁移前的字节当判据——桌面 L4080 同裁）→ `verifyDayText` 三分上桌。
 *  交回 { exists, rawTotal, served, integrity }——**rawTotal＝档行数**（含 bad——⛔ 把尾 N 行读成
 * 「这一天只有 N 笔」）；served＝上桌行（bad 行⛔ 进〔账本⛔ 照单念伪件——盘上原档还在＝取证照留〕）。
 *  本臂归 apiAudit（读面与写面同主人——⇔ audit.rs 的 verify_day/ensure_sealed 同档同构）。 */
export async function readAuditDayVerified(context: vscode.ExtensionContext, date: string): Promise<{
  exists: boolean; rawTotal: number; served: unknown[];
  integrity: VerifyIntegrity | null;
}> {
  const root = projectRoot(context);
  await ensureSealedFor(root);
  const file = vscode.Uri.joinPath(root, '.vv', 'audit', `trace-${date}.jsonl`);
  let raw: string;
  try { raw = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(file))); }
  catch { return { exists: false, rawTotal: 0, served: [], integrity: null }; }
  const key = await auditMacKey();
  const strict = await sealMarkerOk(root, key);
  const v = verifyDayText(raw, date, { key, strict, today: auditDay() });
  return { exists: true, rawTotal: raw.split('\n').filter((l) => l.trim() !== '').length, served: v.lines, integrity: v.integrity };
}
/** 落盘（全根分组整写；context 形参留壳＝调用面不换——flush 恒按**全根**分组〔台账 §四十〕）。 */
export async function flushAudit(_context?: vscode.ExtensionContext): Promise<number> {
  const next = writing.then(() => doFlush(), () => doFlush());
  writing = next.catch(() => 0);                        // 链上⛔ 留 rejected promise（否则下一次催落盘挂在一个没人接的 rejection 上）
  return next;
}
async function doFlush(): Promise<number> {
  if (timer) { clearTimeout(timer); timer = undefined; }
  const macKey = await auditMacKey();
  let writtenTotal = 0;
  // 台账 §四十：按**根**分组整写——每颗根的缓冲落回本根的日档（⛔ 换根错档：旧形全根一缸，flush 的
  //  那一刻当前根是谁就写进谁＝A 的账错档进 B）。
  for (const rootKey of [...pendingByRoot.keys()]) {
    const root = vscode.Uri.file(rootKey);
    if (!await vvReadyRoot(root)) continue;                       // .vv 没了＝账留缓冲等下拍（⛔ 错档他根/⛔ 复活被删目录）
    // RT-08⑤：迁移先行（**取 batch 之前**——seal 账行进 pending 与首枪同批落〔③ 钉抓的顺序病〕；
    //  幂等——标记验得过＝零事；§39③ 未开户＝静默已在闸内）。
    await ensureSealedFor(root);
    const batch = pendingFor(rootKey); pendingByRoot.delete(rootKey);
    if (!batch.length) continue;
    // R456（审查 §3.7 残余）：钥匙读不到/写不出时，旧形 `if (!macKey) return rawLine` 会把整批
    // **无签行静默落盘**，事后与「升级前 legacy 旧账」无法区分＝把事故报成正常。审计的设计边界是
    // 「识别＋抬门槛」，不能自己制造不可识别的行 ⇒ 这批不落盘、原样留缓冲等下一拍，并把原因上屏
    // （`auditChannelState.lastError`）。⛔ 计 lost（行没丢）、⛔ 无锁裸写、⛔ 静默降级。
    if (!macKey) {
      pendingByRoot.set(rootKey, batch);
      lastError = '审计签名钥匙不可用：这批账行暂存缓冲未落盘（⛔ 静默落无签行）';
      continue;
    }
    const file = vscode.Uri.joinPath(root, '.vv', 'audit', `trace-${auditDay()}.jsonl`);
    const readDay = async (): Promise<string[]> => {
      try { return new TextDecoder().decode(await then(vscode.workspace.fs.readFile(file))).split('\n').filter(Boolean); } catch { return []; }
    };
    // 多窗口同工程竞合（两窗同开一档＝两个扩展宿主各写各的；2026-11-08 多窗口面探得）：本壳整写模型
    // ＝读全文→挂批→整写回，两窗同拍时**后写者把先写者那批整批盖没**（链还验得过＝丢得无声）。
    // 整写前再读一拍当探针：变了＝以新拍为准重签重合并（两窗的行都保、链从新尾续＝两不断）；
    // 第二轮照写（重读与写之间的发丝缝仍撞＝他窗下一拍同款探针会把我们这批合并回去＝自愈；
    // 桌面端是 append 模型从不覆写，天然不在此病）。
    for (let attempt = 0; ; attempt++) {
      const base = await readDay();
      // RT-08⑤：签名续链——链头＝档末行 mac（末行 unsigned/新档＝空串重起，⇔ 桌面 last_signed_mac_of 同判）；
      // batch 逐行挂 mac＝**canonical 字母序紧凑落盘**（⇔ serde Value Display 同形——读侧重算逐字节对得上；
      // JSON 数字的整型/浮点标签在 parse 后丢的重算错位病由此断根）。钥匙缺＝unsigned 原样落（在案）。
      let prev = lastSignedMacOfText(base.join('\n'));
      const signedBatch = batch.map((rawLine) => {
        if (!macKey) return rawLine;
        const v = JSON.parse(rawLine) as Record<string, unknown>;
        const m = signLineMac(macKey, prev, v);
        v.mac = m;
        prev = m;
        return canonicalAudit(v);
      });
      let cap = [...base, ...signedBatch];
      let dropped = 0;
      if (cap.length > 500) {
        const keep = 400;
        dropped = cap.length - keep;
        // chainFrom＝**被切段的末行 mac**（滚动切断点的链指针——读侧 `audit.roll` 特判把 prev 重置
        //  成它＝保留段链续〔⛔ 连锁 bad；⛔ 整档重签＝篡改〕；macKey 缺＝不带〔unsigned 面〕）。
        const chainFrom = macKey ? lastSignedMacOfText(cap.slice(0, dropped).join('\n')) : '';
        cap = cap.slice(cap.length - keep);              // ⚠ 留"最后 keep 行"＝从**头部**切，⛔ 写成 slice(dropped)（那会只留 dropped 行，而标记里那句"丢弃最旧 N 行"当场变成第二颗谎——本批证人抓到的就是这一格）
        const roll: AuditLine & { chainFrom?: string } = {
          ts: new Date().toISOString(), traceId: '', tool: null, ref: AUDIT_ROLL_REF, subject: 'audit', channel: 'audit',
          verdict: 'auto', ms: 0, argsDigest: '', configHash: configHash(),
          note: `日档帽 500：本次丢弃最旧 ${dropped} 行（累计 lost=${lost + dropped}）。本行＝滚动标记，⛔ 一次调用`,
          ...(chainFrom ? { chainFrom } : {}),
        };
        // RT-08⑤：滚动标记行按 **prev=''** 签＝链重起声明（验签从 '' 起算自洽；链从 chainFrom 续——
        //  ⛔ 读侧特判逐字同规则）。`lost` 只在真写出的那一轮才记（竞合重来的中间轮 ⛔ 提前入账）。
        if (macKey) cap.unshift(canonicalAudit({ ...roll, mac: signLineMac(macKey, '', roll) }));
        else cap.unshift(JSON.stringify(roll));
      }
      // 竞合探针（只在第一轮）：整写前再读——与挂批基准不同＝他窗刚落过一批，以新拍重来一次。
      if (attempt === 0) {
        const fresh = await readDay();
        if (fresh.join('\n') !== base.join('\n')) continue;
      }
      try {
        await then(vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, '.vv', 'audit'))).catch(() => undefined);
        await then(vscode.workspace.fs.writeFile(file, new TextEncoder().encode(cap.join('\n') + '\n')));
        lost += dropped;
        writtenTotal += batch.length;
        break;
      } catch (e) {
        // 那批⛔ 丢：回到**本根**缓冲等下一次催（盘满/只读/被外部程序占用都是暂时的）。
        // ⚠ 这里⛔ 记 `lost`——行还在缓冲里就没丢，记了＝自检从此喊一颗假警报（只有下面那颗缓冲上限
        //   真裁掉行、以及②的日档滚动才算丢）。留下 `lastError` 让"这一跑写不进去"看得见，且缓冲有顶：
        //   超上限就从最旧一头裁掉并计入 lost（⛔ 无限堆＝把丢账换成炸扩展宿主）。
        lastError = String(e instanceof Error ? e.message : e).slice(0, 200);
        const buf = pendingFor(rootKey);
        buf.unshift(...batch);
        if (buf.length > 2000) {
          const droppedPending = buf.length - 2000;
          pendingByRoot.set(rootKey, buf.slice(droppedPending));
          lost += droppedPending;
        }
        throw e;
      }
    }
  }
  return writtenTotal;
}
