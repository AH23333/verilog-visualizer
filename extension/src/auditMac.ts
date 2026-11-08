/**
 * RT-08⑤／移交④（审计账签字**两壳同签同验**）扩展壳这半——**同一套签法**（⛔ 各签一套：
 * 桌面 `src-tauri/src/audit.rs` 的逐字对齐件）。
 *
 * 对齐要点（逐条照桌面）：
 *  · **钥匙同一把**：`VV_AUDIT_MAC_KEY`（**路径覆盖口**——读那颗文件取前 32 字节）→
 *    `%APPDATA%/verilog-visualizer/audit-mac.key`（首用自造 32 字节真随机〔node:crypto.randomBytes〕；
 *    解不出/造不出/路径缺席＝本进程 unsigned〔console.warn 一声，⛔ 静默降级〕）。
 *  · **行 mac**＝HMAC-SHA256(key, prev_mac ‖ 去 mac 的 canonical 串) 前 16 hex；
 *    **canonical＝键字节序紧凑**（⇔ serde_json Value Display〔BTreeMap 字母序〕——
 *    **写行即 canonical**〔字母序紧凑落盘〕，读侧抠 `,"mac":"<16hex>"` 子串余文即 canonical——
 *    **JSON 数字的整型/浮点标签在 parse 后丢**（"0.0"→0→"0" 的重算错位病由此断根）。
 *  · **链**＝每行 prev＝上一行 mac；档末行 unsigned/档不在＝空串重起（lastSignedMacOfText）。
 *  · **封档**＝存量迁移（现存 trace-*.jsonl 逐颗补签〔解不动的行包 {"raw":…} 再签＝证据照留〕）
 *    ＋封档标记 `.vv/audit-seal.json` 自带 hmac(key,"vv-audit-seal-v1") 前 16 hex（只有钥匙
 *    持有人写得出）；封后 strict＝无签行＝bad（读面判官 verifyDayText）。
 *  · 滚动（扩展壳特有的日档 500 帽）：滚动标记行按 prev='' 签＝链重起点（验签从 '' 起算自洽）；
 *    滚动点后的第一颗保留历史行带的是旧链 mac——**断点一颗 bad 照实呈现**（⛔ 重签历史＝篡改）。
 */
import * as crypto from 'node:crypto';

/** 封档标记的 HMAC 输入（桌面同值——`hmac(key,"vv-audit-seal-v1")` 前 16 hex）。 */
export const SEAL_MARK_INPUT = 'vv-audit-seal-v1';
/** 封档标记文件名（⛔ 进 trace 档目录——桌面同裁〔「当日档只有一颗」那族读数与逐行对账钉都在数目录〕）。 */
export const SEAL_MARKER_REL = '.vv/audit-seal.json';

/** 钥匙路径（`VV_AUDIT_MAC_KEY`〔路径覆盖口〕→ `%APPDATA%/verilog-visualizer/audit-mac.key`）。
 *  两源皆缺＝null（本进程 unsigned——桌面 `let Some(p) = path else { return None }` 同判）。 */
export function auditMacKeyPath(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.VV_AUDIT_MAC_KEY) return env.VV_AUDIT_MAC_KEY;
  if (env.APPDATA) return `${env.APPDATA.replace(/[\\/]+$/, '')}/verilog-visualizer/audit-mac.key`;
  return null;
}

/** HMAC-SHA256 全 hex（调用方切前 16——桌面 `hmac_sha256_hex` 同算）。 */
export function hmacSha256Hex(key: Buffer, msg: string | Buffer): string {
  return crypto.createHmac('sha256', key).update(msg).digest('hex');
}

/** canonical（键字节序紧凑递归——⇔ serde_json Value Display〔BTreeMap 字母序〕；
 *  undefined 键不落（⇔ serde 没有 undefined——建行时可选键缺＝不存在同判）。 */
export function canonicalAudit(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalAudit).join(',')}]`;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalAudit(o[k])}`).join(',')}}`;
}

/** 一颗账行签名：mac＝HMAC-SHA256(key, prev ‖ canonical(lineObj)) 前 16 hex（桌面 `sign_line` 同算——
 *  lineObj 是**去 mac** 的形状）。 */
export function signLineMac(key: Buffer, prev: string, lineObj: unknown): string {
  return hmacSha256Hex(key, prev + canonicalAudit(lineObj)).slice(0, 16);
}

/** 档的链尾 mac（末行带 mac＝它；末行 unsigned 或档不在＝空串＝链从这重起——桌面同判）。 */
export function lastSignedMacOfText(raw: string): string {
  const lines = raw.split('\n').filter((l) => l.trim() !== '');
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const v = JSON.parse(lines[i]) as { mac?: unknown };
      return typeof v?.mac === 'string' ? v.mac : '';
    } catch { return ''; }
  }
  return '';
}

/** 读侧抠 mac（字母序紧凑行文里 mac 的位置三族：标准账行＝中键 `,"mac":"x"`〔configHash 与 ms
 *  之间〕；raw 包行/标记行＝**首键** `{"mac":"x",`；唯一键＝`{"mac":"x"}`——auditMacChain ③ 钉
 *  抓的就是只认中键的钝判）。命中＝{ mac, canonical }（余文即签名输入）；无 mac＝null。 */
export function stripMacFromLine(lineText: string): { mac: string; canonical: string } | null {
  const m = /(^\{|,)"mac":"([0-9a-f]{16})"(,?)/.exec(lineText);
  if (!m) return null;
  // 抠法按尾逗号分两路（⛔ 中键一路抠——`A,"mac":"x",B` 整段去＝前后两颗逗号同灭〔"h""ms" 粘连病，
  //  canonical 行文里 mac 恒是中键＝正常签行全被抠坏：①钉抓的就是它〕）：有尾逗号＝去 `"mac":"x",`
  // （前导符号〔{/,〕留——那颗逗号归后键）；无尾逗号＝去整段（尾键连前逗号同去；唯一键 `{"mac":"x"}` 留 `{}`）。
  const keepHead = m[3] === ',' ? m[1].length : (m[1] === '{' ? 1 : 0);
  const start = m.index + keepHead;
  const removeLen = m[0].length - keepHead;
  return { mac: m[2], canonical: lineText.slice(0, start) + lineText.slice(start + removeLen) };
}

/** 封档标记的 mac（hmac(key, SEAL_MARK_INPUT) 前 16 hex——只有钥匙持有人写得出）。 */
export function sealMarkerMac(key: Buffer): string {
  return hmacSha256Hex(key, SEAL_MARK_INPUT).slice(0, 16);
}

/** 读面验签的完整性读数（⇔ 桌面 verify_day 回包同键）。 */
export interface VerifyIntegrity {
  mode: 'hmac-sha256-chain'; keyPresent: boolean; sealed: boolean;
  verified: number; legacy: number; bad: number; rejected: number; firstBadLine: number | null; futureDated: boolean;
}

/** 读面验签（⇔ 桌面 `verify_day` 同形）：逐行三分 verified/legacy/bad＋倒填日期整行 bad＋
 *  **strict（封档在册）＝无签行＝bad**（未封＝legacy 照服务）；bad 行⛔ 进 lines（账本⛔ 照单念伪件，
 *  盘上原档还在＝取证照留）；钥匙缺席＝签名行按 legacy 服务且 keyPresent:false
 *  （⛔ 冤枉——钥匙丢过的机器上旧账全判 bad＝把事故报成攻击）。 */
export function verifyDayText(raw: string, day: string, opts: { key: Buffer | null; strict: boolean; today: string }): {
  lines: unknown[]; integrity: VerifyIntegrity;
} {
  const future = day > opts.today;
  let prev = '';
  let verified = 0, legacy = 0, bad = 0;
  let firstBad: number | null = null;
  const served: unknown[] = [];
  const rows = raw.split('\n').filter((l) => l.trim() !== '');
  rows.forEach((l, i) => {
    const markBad = (): void => { bad += 1; if (firstBad === null) firstBad = i; };
    if (future) { markBad(); return; }
    // JSON 解不动＝bad（桌面同判——坏行连「按 legacy 服务」的资格都没有）
    let parsed: { ref?: unknown; chainFrom?: unknown };
    try { parsed = JSON.parse(l) as typeof parsed; } catch { markBad(); return; }
    // 滚动标记行＝**链重起声明**（扩展壳特有的日档 500 帽）：本身按 prev='' 验；**链从
    //  chainFrom**（被切段的末行 mac）续——⛔ 整档重签＝篡改（滚动切断点照实记在这颗上；
    //  无 chainFrom 的旧滚动行＝prev 落该行 mac〔旧行为——断点连锁照实呈现〕）。
    if (parsed.ref === 'audit.roll') {
      const signedRoll = stripMacFromLine(l);
      if (!signedRoll) { if (opts.strict) { markBad(); return; } legacy += 1; served.push(parsed); return; }
      if (!opts.key) { legacy += 1; served.push(parsed); return; }
      if (hmacSha256Hex(opts.key, signedRoll.canonical).slice(0, 16) === signedRoll.mac) {
        verified += 1;
        prev = typeof parsed.chainFrom === 'string' ? parsed.chainFrom : signedRoll.mac;
        served.push(parsed);
      } else { markBad(); }
      return;
    }
    const signed = stripMacFromLine(l);
    if (!signed) {
      // 封档后无签行＝篡改（⛔ legacy 通道照单收——伪造账后门）；未封＝legacy 照旧
      if (opts.strict) { markBad(); return; }
      legacy += 1; served.push(JSON.parse(l)); return;
    }
    if (!opts.key) { legacy += 1; served.push(JSON.parse(l)); return; }
    const expect = hmacSha256Hex(opts.key, prev + signed.canonical).slice(0, 16);
    if (expect === signed.mac) { verified += 1; prev = signed.mac; served.push(JSON.parse(l)); } else { markBad(); }
  });
  return {
    lines: served,
    integrity: {
      mode: 'hmac-sha256-chain', keyPresent: opts.key !== null, sealed: opts.strict,
      verified, legacy, bad, rejected: bad, firstBadLine: firstBad, futureDated: future,
    },
  };
}
