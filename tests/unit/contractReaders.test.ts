// R209／#136：契约字段的**读者核对尺**（census）。
// 这颗尺存在的理由是一条先例：`sources` 在两份 schema 里承诺 builtin/project 之分、在默认账里写着
// "builtin"，而运行期**零读者**——枚举值"project"从来折不出来（fold 只产内置那份）。#136 定的规矩：
// **契约字段要么有读者、要么从说明书里摘掉**，⛔ 留"写了而没人管"的第三种。
// 做法：枚举默认账（顶层＋条目级）实际在用的每一颗键，逐颗要求一颗**读者锚**——源文件里那句
// 真读它的代码。锚消失＝读者没了＝红；账里冒出白名单外的新键＝红（新字段要么带读者进名册，要么别写）。
// ⚠ 射程（⛔ 读成"运行期行为测过了"）：这里只证明"账里的每颗键在扩展源里有人念"，念得对不对是
// 各自档的事；桌面侧 gates.rs 的 fold 由 cargo 档与 apiOverlay.test ③ 钉。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const defaults = JSON.parse(read('extension/api/vv-api.defaults.json'));

interface Reader {
  /** 读者所在的源文件（相对仓根）。 */
  file: string;
  /** 必须在该文件在场的原文锚（⛔ 手写"某某函数会读它"——锚消失即红）。 */
  anchor: string;
  /** 这颗读者是谁、什么时候裁的。 */
  note: string;
}

/** 顶层＋条目级全名册。零实例旋钮也登记：一旦写进默认账，这颗尺立即要求读者在场。 */
const READERS: Record<string, Reader> = {
  // ── 顶层 ──
  apiVersion: { file: 'extension/src/toolsDomain.ts', anchor: 'apiVersion: c.apiVersion', note: 'sys.listTools／sys.selfCheck 上行' },
  schemaVersion: { file: 'extension/src/toolsDomain.ts', anchor: 'schemaVersion: c.schemaVersion ?? null', note: 'sys.selfCheck 上行（R206 之前唯一顶层读者之一）' },
  surfacesGlobal: { file: 'extension/src/toolsDomain.ts', anchor: 'surfacesGlobal: c.surfacesGlobal ?? {}', note: '端点总开关上行（闸①的读法）' },
  tools: { file: 'extension/src/toolsDomain.ts', anchor: 'c.tools[tool.id]', note: 'sys.listTools 逐颗行拼装' },
  // ── 条目级（名册里每颗键都要有实例在场，颗数由下面那圈循环现算）──
  perm: { file: 'extension/src/toolsDomain.ts', anchor: 'ct?.perm', note: 'sys.listTools 行' },
  sideEffects: { file: 'extension/src/toolsDomain.ts', anchor: 'ct?.sideEffects', note: 'sys.listTools 行' },
  surfaces: { file: 'extension/src/toolsDomain.ts', anchor: 'ct?.surfaces', note: 'sys.listTools 行' },
  ref: { file: 'extension/src/toolsDomain.ts', anchor: 'ct?.ref', note: 'sys.listTools 行（describeTool 另有 ?? 兜底）' },
  returns: { file: 'extension/src/toolsDomain.ts', anchor: 'ct?.returns', note: 'sys.listTools 行（契约 returns 的家＝schema，contractReturns 档对真回包）' },
  since: { file: 'extension/src/toolsDomain.ts', anchor: 'ct?.since', note: 'sys.listTools 行' },
  requiresApproval: { file: 'extension/src/toolsDomain.ts', anchor: '!!ct?.requiresApproval', note: 'sys.listTools 行（HITL 下限的读法）' },
  idempotent: { file: 'extension/src/toolsDomain.ts', anchor: 'ct.idempotent === true', note: 'sys.describeTool 契约块（MCP_CONNECT §四第 6 条教 agent 看它）' },
  description: { file: 'extension/src/dispatch.ts', anchor: '?.description || meta.title', note: 'R194/#102 裁的读者＝host 名册兜底；§⑤ 钉 description 只准 rpc 面持有——⛔ 摘' },
  // ── 零实例旋钮（R208/#121：现读账里没有；读者＝MCP 桥已在等）──
  timeoutMs: { file: 'mcp/mcp-server.cjs', anchor: 'knobMap = new Map(tools.map((t) => [t.id, {', note: '桥的超时分档（契约折后值）' },
  maxConcurrent: { file: 'mcp/mcp-server.cjs', anchor: 'knobMap = new Map(tools.map((t) => [t.id, {', note: '桥的每工具并发帽' },
};

const topKeys = Object.keys(defaults).sort();
const entryKeys = [...new Set(Object.values(defaults.tools).flatMap((t) => Object.keys(t as object)))].sort();

describe('R209／#136 契约读者名册：账里每颗键都得有人念（⛔ "写了而没人管"）', () => {
  it('顶层＋条目级实际在用的键，逐颗有读者条目（新键要么带读者进名册，要么别写）', () => {
    expect(topKeys.length, '顶层键颗数门槛（少一颗＝枚举写岔了）').toBeGreaterThanOrEqual(4);
    expect(entryKeys.length, '条目级键颗数门槛').toBeGreaterThanOrEqual(9);
    const orphanTop = topKeys.filter((k) => !READERS[k]);
    const orphanEntry = entryKeys.filter((k) => !READERS[k]);
    expect(orphanTop, `顶层键没进读者名册：${orphanTop.join('/')}（#136：要么给读者，要么摘掉）`).toEqual([]);
    expect(orphanEntry, `条目级键没进读者名册：${orphanEntry.join('/')}（#136：要么给读者，要么摘掉）`).toEqual([]);
  });

  it('每颗读者锚都在源文件在场（锚消失＝读者没了＝这颗字段成了无主说明）', () => {
    const missing: string[] = [];
    for (const [key, r] of Object.entries(READERS)) {
      const src = read(r.file);
      if (!src.includes(r.anchor)) missing.push(`${key} → ${r.file} 锚「${r.anchor}」`);
    }
    expect(missing, `读者锚消失：\n${missing.join('\n')}`).toEqual([]);
  });

  it('R209 摘掉的 `sources` ⛔ 回潮（默认账顶层与两壳名册都不再有它）', () => {
    expect(topKeys, '默认账顶层又写回 sources＝零读者字段复活').not.toContain('sources');
    // 两壳同尺：TS 名册由 apiOverlay.test ③ 钉；这里钉桌面镜像的颗数与在场形状
    const rust = read('src-tauri/src/gates.rs');
    expect(rust, '桌面名册颗数钉（6＝sources 摘后的形状）').toContain('OVERLAY_TOP_KEYS: [&str; 6]');
    expect(rust.slice(rust.indexOf('OVERLAY_TOP_KEYS'), rust.indexOf('INTRINSIC_KEYS')),
      '桌面 OVERLAY_TOP_KEYS 列表里⛔ 还有 sources').not.toContain('"sources"');
    expect(read('extension/schemas/vv-api.schema.json'), '产品 schema 还在声明 sources').not.toContain('"sources"');
    expect(read('extension/schemas/vv-api-overlay.schema.json'), '收窄 schema 还在容忍 sources').not.toContain('"sources"');
  });
});
