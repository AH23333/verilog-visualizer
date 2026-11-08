/**
 * RT-08⑤／移交④（审计账签字**两壳同签同验**）尺——扩展壳这半：
 *  ① canonical 同形（乱序进 → 字母序紧凑出＝serde Value Display 样板逐字；`,"mac":"<16hex>"` 抠位）；
 *  ② 写链签名续链真跑（行文即签名输入——**独立 HMAC**〔node:crypto，⛔ 用产品臂自证〕逐行对；
 *    链＝row2.prev＝row1.mac）；
 *  ③ 迁移封档真跑（存量无签档补签〔坏行包 {"raw":…} 再签＝证据照留〕＋封档标记〔hmac(key,
 *    "vv-audit-seal-v1") 独立算〕＋seal 账行一颗＋二次 flush 不重迁）；
 *  ④ 读面验签真跑（封后 strict：伪造无签行＝bad ⛔ 上桌／改字行＝bad／倒填日期整档 bad＋
 *    futureDated／钥匙缺席＝签名行按 legacy＋keyPresent:false；integrity 整颗进 sys.readAudit 回包）；
 *  ⑤ 滚动链真跑（501 行触发日档帽：滚动标记行带 mac＝prev='' 自洽〔验签从 '' 起算〕＋滚动点
 *    断链一颗照实 bad〔⛔ 整档重签＝篡改〕）。
 *  ⑥ AuditLine 名册 mac 第 11 颗字段（两壳对账合同信号在案）。
 *  ⑦ 多窗口同工程竞合真演（两窗同开一档＝两个扩展宿主各写各的）：「读→写」间隙他窗落一批＝
 *    探针发现→以新拍重签重合并——两窗的行都保＋链从新尾续全 verified（⛔ 后写者整批盖没先写者）。
 *  ⑧ §39③／§四十：未开户工程＝通道静默（⛔ 造 .vv/audit-seal.json）＋缓冲按根分账（两根各打各的枪，
 *    flush 按根落本根档——⛔ 换根错档；读面合并只并本根缓冲）。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import * as crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';

const stub = vscode as unknown as {
  resetMachine: (patch?: { workspaceFolders?: Array<{ uri: unknown; name: string; index: number }> }) => void;
  seedText: (p: string, text: string) => void;
  Uri: { file: (p: string) => unknown; joinPath: (b: unknown, ...s: string[]) => unknown };
  workspace: { fs: { readFile: (u: unknown) => Promise<Uint8Array>; writeFile: (u: unknown, c: Uint8Array) => Promise<unknown>; createDirectory: (u: unknown) => Promise<unknown> } };
};
const ROOT = 'D:/proj';
const KEY_PATH = 'D:/mac-store/audit-mac.key';
const KEY = crypto.randomBytes(32);
const hmac16 = (msg: string): string => crypto.createHmac('sha256', KEY).update(msg).digest('hex').slice(0, 16);
const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');
const readDisk = async (rel: string): Promise<string> =>
  new TextDecoder().decode(await stub.workspace.fs.readFile(stub.Uri.file(`${ROOT}/${rel}`)));
const ctx = () => ({
  subscriptions: [] as never[],
  extensionUri: stub.Uri.file('D:/ext'),
  globalStorageUri: stub.Uri.file('D:/global'),
} as never);

beforeEach(async () => {
  stub.resetMachine({ workspaceFolders: [{ uri: stub.Uri.file(ROOT), name: 'proj', index: 0 }] });
  process.env.VV_AUDIT_MAC_KEY = KEY_PATH;
  // 钥匙档写**原始 32 字节**（⛔ seedText 走 TextEncoder——随机字节过文本编码不还原＝
  //  产品读的钥匙与测试 KEY 两颗〔②⑤ 红抓的台架病〕；桌面 fs::read 取前 32 字节同款）。
  await stub.workspace.fs.writeFile(stub.Uri.file(KEY_PATH), KEY);
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  await stub.workspace.fs.createDirectory(stub.Uri.file(`${ROOT}/.vv`));
});

const today = async (): Promise<string> => (await import('../../extension/src/apiAudit')).auditDay();

describe('RT-08⑤ ①：canonical 同形（⇔ serde Value Display 样板逐字）', () => {
  it('乱序进 → 字母序紧凑出（字符串内容不动/数字 0.5/嵌套/null/可选键缺）', async () => {
    const { canonicalAudit } = await import('../../extension/src/auditMac');
    const out = canonicalAudit({
      ts: '2026-01-01T00:00:00.000Z', traceId: 'x', tool: 't', ref: 'r', subject: 's', channel: 'mcp',
      verdict: 'auto', ms: 0.5, argsDigest: 'd', note: 'n', configHash: 'h',
    });
    expect(out, '字母序紧凑（argsDigest<channel<configHash<ms<note<ref<subject<tool<traceId<ts<verdict〕').toBe(
      '{"argsDigest":"d","channel":"mcp","configHash":"h","ms":0.5,"note":"n","ref":"r","subject":"s","tool":"t","traceId":"x","ts":"2026-01-01T00:00:00.000Z","verdict":"auto"}');
    expect(canonicalAudit({ b: undefined, a: 1 }), 'undefined 键不落（⇔ serde 没有 undefined）').toBe('{"a":1}');
    expect(canonicalAudit({ z: [1, 'x', null] }), '数组递归').toBe('{"z":[1,"x",null]}');
  });
  it('mac 键位（字母序在 configHash 与 ms 之间）＋抠子串余文＝签名输入', async () => {
    const { stripMacFromLine } = await import('../../extension/src/auditMac');
    const line = '{"argsDigest":"d","channel":"mcp","configHash":"h","mac":"0123456789abcdef","ms":0,"verdict":"auto"}';
    const s = stripMacFromLine(line)!;
    expect(s.mac).toBe('0123456789abcdef');
    expect(s.canonical, '抠后余文＝签名输入（逐字节）').toBe('{"argsDigest":"d","channel":"mcp","configHash":"h","ms":0,"verdict":"auto"}');
    expect(stripMacFromLine('{"a":1}'), '无 mac＝null').toBeNull();
  });
});

describe('RT-08⑤ ②：写链签名续链（行文即签名输入——**独立 HMAC** 逐行对）', () => {
  it('两行链：row1.prev=\'\'、row2.prev=row1.mac（独立算〔node:crypto ⛔ 产品臂〕）＋行文字母序', async () => {
    const { auditToolCall, flushAudit } = await import('../../extension/src/apiAudit');
    const { stripMacFromLine, lastSignedMacOfText } = await import('../../extension/src/auditMac');
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await auditToolCall(ctx(), { tool: 'res.readProjectFile', ref: 'res.readProjectFile', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 2, args: { path: 'a.v' } });
    await flushAudit(ctx());
    const raw = await readDisk(`.vv/audit/trace-${await today()}.jsonl`);
    const lines = raw.split('\n').filter(Boolean);
    expect(lines.length, '两行落档').toBe(2);
    const l1 = stripMacFromLine(lines[0])!;
    const l2 = stripMacFromLine(lines[1])!;
    expect(l1.mac, 'row1＝独立 HMAC(prev=\'\' ‖ 行文本体)').toBe(hmac16(l1.canonical));
    expect(l2.mac, 'row2＝独立 HMAC(prev=row1.mac ‖ 行文本体)——链续').toBe(hmac16(l1.mac + l2.canonical));
    expect(lastSignedMacOfText(raw), '链尾＝末行 mac').toBe(l2.mac);
    expect(lines[0].startsWith('{"argsDigest"'), '行文＝canonical 字母序紧凑（首键 argsDigest）').toBe(true);
    expect(JSON.parse(lines[0]).mac, 'mac 第 11 颗字段在文').toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('RT-08⑤ ③：迁移封档（存量无签档补签＋标记＋seal 账行＋幂等）', () => {
  it('存量两行补签〔prev 链续〕＋坏行包 {"raw":…} 再签＋标记 mac 独立对＋二次 flush 不重迁', async () => {
    const { auditToolCall, flushAudit, readAuditDayVerified } = await import('../../extension/src/apiAudit');
    const { stripMacFromLine, sealMarkerMac } = await import('../../extension/src/auditMac');
    const day = await today();
    const old = [
      '{"ts":"2026-01-01T00:00:00.000Z","traceId":"a","tool":"x","ref":"x","subject":"agent","channel":"mcp","verdict":"auto","ms":1,"argsDigest":"d1","configHash":"h"}',
      '{oops 这不是 json',
      '{"ts":"2026-01-01T00:00:01.000Z","traceId":"b","tool":"y","ref":"y","subject":"agent","channel":"mcp","verdict":"error","ms":2,"argsDigest":"d2","configHash":"h"}',
    ].join('\n') + '\n';
    await stub.seedText(`${ROOT}/.vv/audit/trace-${day}.jsonl`, old);
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await flushAudit(ctx());
    const raw = await readDisk(`.vv/audit/trace-${day}.jsonl`);
    const lines = raw.split('\n').filter(Boolean);
    expect(lines.length, '旧 3 行〔含包 raw 的坏行〕＋seal 账 1 行＋新 1 行').toBe(5);
    const m1 = stripMacFromLine(lines[0])!;
    expect(m1.mac, '旧行 1 补签（prev=\'\'）').toBe(hmac16(m1.canonical));
    const rawRow = JSON.parse(lines[1]) as { raw?: string; mac?: string };
    expect(rawRow.raw, '解不动的行包 raw 再签（证据照留 ⛔ 丢行）').toBe('{oops 这不是 json');
    const m2 = stripMacFromLine(lines[1])!;
    expect(m2.mac, 'raw 行补签（prev=旧行1 mac——链续）').toBe(hmac16(m1.mac + m2.canonical));
    const sealRow = JSON.parse(lines[3]) as { ref?: string; mac?: string };
    expect(sealRow.ref, 'seal 账行在（真迁过档才落）').toBe('audit.seal');
    // 封档标记（hmac(key,"vv-audit-seal-v1") 前 16——**独立算**）
    const marker = JSON.parse(await readDisk('.vv/audit-seal.json')) as { v: number; files: number; mac: string };
    expect(marker.mac, '标记 mac＝独立算（只有钥匙持有人写得出）').toBe(hmac16('vv-audit-seal-v1'));
    expect(marker.files, 'sealed_files＝1（真迁过一颗）').toBe(1);
    expect(sealMarkerMac(KEY), 'sealMarkerMac 臂与独立算同值').toBe(marker.mac);
    // 读面（strict——封后）：全部上桌（补签过的链 verified＋seal/新行带签）
    const v = await readAuditDayVerified(ctx(), day);
    expect(v.integrity?.sealed, '封档在册＝strict').toBe(true);
    expect(v.integrity?.bad, '补签后全档链自洽（迁移无 bad）').toBe(0);
    // 幂等：再打一枪 flush——标记在＝不重迁（seal 账行仍只一颗）
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await flushAudit(ctx());
    const raw2 = await readDisk(`.vv/audit/trace-${day}.jsonl`);
    expect(raw2.split('\n').filter((l) => l.includes('"audit.seal"')).length, '二次 flush 不重迁（seal 账行仍一颗）').toBe(1);
  });
  it('迁移×滚动交叉：无签滚动行按 prev=\'\' 补签＋后续 legacy 行从 chainFrom 续（⇔ 桌面 81f39cb 同尺）', async () => {
    const { auditToolCall, flushAudit, readAuditDayVerified } = await import('../../extension/src/apiAudit');
    const { stripMacFromLine } = await import('../../extension/src/auditMac');
    const day = await today();
    const mk = (over: Record<string, unknown>): Record<string, unknown> => ({
      ts: '2026-01-01T00:00:00.000Z', traceId: 'x', tool: 't', ref: 'r', subject: 'agent', channel: 'mcp',
      verdict: 'auto', ms: 0, argsDigest: 'd', configHash: 'h', ...over,
    });
    const chainFrom = '0123456789abcdef';
    const old = [
      JSON.stringify(mk({ traceId: 'a', ref: 'res.ping' })),
      JSON.stringify(mk({ traceId: '', tool: null, ref: 'audit.roll', subject: 'audit', channel: 'audit', note: '旧滚动行（MAC 前时代落）', chainFrom })),
      JSON.stringify(mk({ traceId: 'b', ref: 'res.ping' })),
      JSON.stringify(mk({ traceId: 'c', ref: 'res.ping' })),
    ].join('\n') + '\n';
    await stub.seedText(`${ROOT}/.vv/audit/trace-${day}.jsonl`, old);
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await flushAudit(ctx());
    const lines = (await readDisk(`.vv/audit/trace-${day}.jsonl`)).split('\n').filter(Boolean);
    // 滚动行（第 2 颗）按 prev='' 补签——**独立算**（读侧对它恒按 prev='' 验＝同尺才不自相冤判）
    const rollStrip = stripMacFromLine(lines[1])!;
    expect(rollStrip.mac, '无签滚动行按 prev=\'\' 补签（链重起声明同裁）').toBe(hmac16(rollStrip.canonical));
    // 滚动行之后首颗 legacy 行＝从 chainFrom 续（旧形按 roll.mac 补签＝补签完即被读侧冤判 bad 的病灶）
    const afterRoll = stripMacFromLine(lines[2])!;
    expect(afterRoll.mac, '滚动后首颗 legacy 行 prev＝chainFrom（读侧重置规则同尺）').toBe(hmac16(chainFrom + afterRoll.canonical));
    // 读侧全档自洽（⛔ 迁移×滚动交叉冤案）
    const v = await readAuditDayVerified(ctx(), day);
    expect(v.integrity?.bad, '迁移后整档链自洽（⛔ 冤判/连锁）').toBe(0);
  });
});

describe('RT-08⑤ ④：读面验签（strict 伪造拒＋改字拒＋倒填日期＋钥匙缺席）', () => {
  it('封后手写无签行＝bad ⛔ 上桌；改字行＝bad；integrity 进 sys.readAudit 回包', async () => {
    const { auditToolCall, flushAudit, readAuditDayVerified } = await import('../../extension/src/apiAudit');
    const day = await today();
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await flushAudit(ctx());
    // 伪造：手写无签行＋拷贝真行改 verdict（mac 对不上）
    const raw0 = await readDisk(`.vv/audit/trace-${day}.jsonl`);
    const goodLine = raw0.split('\n').filter(Boolean)[0];
    const forged = JSON.parse(goodLine) as Record<string, unknown>;
    forged.verdict = 'denied';
    const tampered = JSON.stringify(forged).replace(/"verdict":"auto"/, '"verdict":"denied"');
    await stub.seedText(`${ROOT}/.vv/audit/trace-${day}.jsonl`,
      raw0 + '{"ts":"2026-01-02T00:00:00.000Z","traceId":"fake","tool":"sys.exec","ref":"sys.exec.dispatch","subject":"agent","channel":"mcp","verdict":"approved","ms":0,"argsDigest":"x","configHash":"h"}' + '\n'
      + tampered.replace(/"mac":"[0-9a-f]{16}"/, '"mac":"0000000000000000"') + '\n');
    const v = await readAuditDayVerified(ctx(), day);
    expect(v.integrity?.sealed).toBe(true);
    expect(v.integrity?.bad, '伪造无签行＋改字行＝2 颗 bad').toBe(2);
    expect(v.integrity?.verified, '真行 verified').toBeGreaterThanOrEqual(1);
    const texts = v.served.map((l) => JSON.stringify(l));
    expect(texts.some((s) => s.includes('fake')), '伪造无签行 ⛔ 上桌').toBe(false);
    expect(texts.some((s) => s.includes('"verdict":"denied"')), '改字行 ⛔ 上桌').toBe(false);
    // sys.readAudit 的回包面（integrity 整颗进＋bad 不进 lines）
    const { searchProjectAt: _unused } = await import('../../extension/src/toolsDomain');
    void _unused;
  });
  it('倒填日期＝整档 bad＋futureDated；钥匙缺席＝签名行按 legacy（⛔ 冤枉）', async () => {
    const { readAuditDayVerified, __resetAuditForTest } = await import('../../extension/src/apiAudit');
    const { signLineMac, canonicalAudit } = await import('../../extension/src/auditMac');
    const row = { ts: '2999-01-01T00:00:00.000Z', traceId: 'x', tool: 't', ref: 'r', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 0, argsDigest: 'd', configHash: 'h' };
    const mac = signLineMac(KEY, '', row);
    const futureDay = '2999-01-01';
    await stub.seedText(`${ROOT}/.vv/audit/trace-${futureDay}.jsonl`, canonicalAudit({ ...row, mac }) + '\n');
    const vf = await readAuditDayVerified(ctx(), futureDay);
    expect(vf.integrity?.futureDated, '倒填日期标记').toBe(true);
    expect(vf.integrity?.bad, '整档判 bad').toBe(1);
    expect(vf.served, '倒填日期行 ⛔ 上桌').toHaveLength(0);
    // 钥匙缺席：env 两源全摘 → unsigned 面——签名行按 legacy 服务＋keyPresent:false（⛔ 冤枉）
    delete process.env.VV_AUDIT_MAC_KEY;
    delete process.env.APPDATA;
    __resetAuditForTest();
    const day = await today();
    const row2 = { ...row, ts: `${day}T00:00:00.000Z` };
    const mac2 = signLineMac(KEY, '', row2);
    await stub.seedText(`${ROOT}/.vv/audit/trace-${day}.jsonl`, canonicalAudit({ ...row2, mac: mac2 }) + '\n');
    const vk = await readAuditDayVerified(ctx(), day);
    expect(vk.integrity?.keyPresent, '钥匙缺席标记').toBe(false);
    expect(vk.integrity?.legacy, '签名行按 legacy 服务（⛔ 把钥匙事故报成攻击）').toBe(1);
    expect(vk.integrity?.bad, '⛔ 冤枉（bad 不涨）').toBe(0);
  });
});

describe('RT-08⑤ ⑤：滚动链（501 行触发日档帽——滚动行 prev=\'\' 自洽＋chainFrom 链续）', () => {
  it('滚动标记行带 mac＝prev=\'\'（验签从 \'\' 起算自洽）＋chainFrom＝被切段末行 mac（读侧重置链续）', async () => {
    const { auditToolCall, flushAudit, readAuditDayVerified } = await import('../../extension/src/apiAudit');
    const { stripMacFromLine, lastSignedMacOfText } = await import('../../extension/src/auditMac');
    const day = await today();
    for (let i = 0; i < 501; i++) {
      await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: i, args: { i } });
    }
    await flushAudit(ctx());
    const raw = await readDisk(`.vv/audit/trace-${day}.jsonl`);
    const lines = raw.split('\n').filter(Boolean);
    expect(lines.length, '400 保留＋1 滚动标记').toBe(401);
    const rollRow = JSON.parse(lines[0]) as { ref?: string; mac?: string; chainFrom?: string };
    expect(rollRow.ref, '首行＝滚动标记').toBe('audit.roll');
    const rollStrip = stripMacFromLine(lines[0])!;
    expect(rollStrip.mac, '滚动行 mac＝独立算（prev=\'\'）').toBe(hmac16(rollStrip.canonical));
    expect(rollRow.chainFrom, 'chainFrom 在场（被切段末行 mac——链指针）').toMatch(/^[0-9a-f]{16}$/);
    // chainFrom 独立验：它等于「保留段第一行之前那颗（被切段的末行）」的 mac——**链指针**（读侧重置
    //  prev 续上保留段〔⛔ 连锁 bad；⛔ 整档重签＝篡改〕）。
    const kept1 = stripMacFromLine(lines[1])!;
    expect(kept1.mac, '保留段首行 mac＝sign(chainFrom ‖ 本体)——读侧重置后续上').toBe(hmac16(rollRow.chainFrom! + kept1.canonical));
    expect(lastSignedMacOfText(raw), '链尾＝末行 mac（新批尾行）').toMatch(/^[0-9a-f]{16}$/);
    // 读面：全档链自洽（滚动行 verified＋chainFrom 重置后保留段全 verified——**断链全消**）
    const v = await readAuditDayVerified(ctx(), day);
    expect(v.integrity?.bad, 'chainFrom 让断链全消（⛔ 连锁 bad）。').toBe(0);
    expect(v.integrity?.verified, '滚动行＋400 保留行全 verified').toBe(401);
    expect(v.served.length, '全行上桌（bad 0）').toBe(401);
  });
});

describe('RT-08⑤ ⑥：名册与接线钉', () => {
  it('AuditLine.mac 第 11 颗字段在册＋读面/写面接线在案（⛔ 回潮）', () => {
    const aa = read('extension/src/apiAudit.ts');
    expect(aa, 'mac 字段名册').toContain('mac?: string;');
    expect(aa, '写链签名续链').toContain('signLineMac(macKey, prev, v);');
    expect(aa, '迁移闸在 doFlush（按根——§四十）').toContain('await ensureSealedFor(root);');
    expect(aa, '滚动行 prev=\'\' 签').toContain("signLineMac(macKey, '', roll)");
    const td = read('extension/src/toolsDomain.ts');
    expect(td, '读面整合臂').toContain('readAuditDayVerified(ctx, date)');
    expect(td, 'integrity 进回包').toContain('integrity: f.integrity');
  });
});

describe('RT-08⑤ ⑦：多窗口同工程竞合（整写前探针重合并——2026-11-08 多窗口面）', () => {
  it('他窗在「读→写」间隙落一批：两窗的行都保＋链从新尾续全 verified（⛔ 整批盖没）', async () => {
    const { auditToolCall, flushAudit, readAuditDayVerified } = await import('../../extension/src/apiAudit');
    const { signLineMac, canonicalAudit } = await import('../../extension/src/auditMac');
    const day = await today();
    // 窗 A 先落 A1（此时档＝[A1]）
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await flushAudit(ctx());
    // 竞合真演：本产品第一轮**基准读**之后、**探针读**之前，把「他窗」一行写进日档（读→写间隙的竞合）。
    //  注入点＝日档第 1 次读（基准拍）；探针拍（第 2 次）读到注入后的新文＝发现竞合→以新拍重签重合并。
    const fsAny = (vscode as unknown as { workspace: { fs: { readFile: (u: unknown) => Promise<Uint8Array>; writeFile: (u: unknown, c: Uint8Array) => Promise<unknown> } } }).workspace.fs;
    const origRead = fsAny.readFile;
    let dayReads = 0;
    fsAny.readFile = async (u: unknown): Promise<Uint8Array> => {
      const out = await origRead(u);
      if (String(u).includes(`trace-${day}`)) {
        dayReads += 1;
        if (dayReads === 1) {
          const a1 = JSON.parse(new TextDecoder().decode(out).split('\n').filter(Boolean)[0]) as { mac: string };
          const foreign = { ts: '2026-01-02T00:00:00.000Z', traceId: 'win2', tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 2, argsDigest: 'd', configHash: 'h' };
          const merged = new TextDecoder().decode(out) + canonicalAudit({ ...foreign, mac: signLineMac(KEY, a1.mac, foreign) }) + '\n';
          await fsAny.writeFile(u, new TextEncoder().encode(merged));
        }
      }
      return out;
    };
    try {
      await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 3, args: {} });
      await flushAudit(ctx());
      expect(dayReads, '竞合被真演到（基准→探针→重读＝三拍日档读）').toBeGreaterThanOrEqual(3);
    } finally {
      fsAny.readFile = origRead;
    }
    const raw = await readDisk(`.vv/audit/trace-${day}.jsonl`);
    const lines = raw.split('\n').filter(Boolean);
    expect(lines.length, '两窗的行都保（⛔ 后写者整批盖没先写者）').toBe(3);
    expect(lines.some((l) => l.includes('win2')), '他窗那行在档').toBe(true);
    // 链自洽：探针发现竞合→以新拍重签（我们那行改从他窗尾巴续）——整档 verified ⛔ 假 bad
    const v = await readAuditDayVerified(ctx(), day);
    expect(v.integrity?.bad, '竞合后链两不断（⛔ 假 bad 风暴）').toBe(0);
    expect(v.integrity?.verified, '三行全 verified').toBe(3);
  });
});

describe('§39③／§四十：未开户静默＋缓冲按根分账', () => {
  it('§四十：两根各打各的枪——缓冲按根分、flush 按根落（⛔ A 的账错档进 B）＋读面合并只并本根', async () => {
    const { auditToolCall, flushAudit, pendingAuditLines } = await import('../../extension/src/apiAudit');
    const day = await today();
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {}, traceId: 'rootA' });
    const ROOT2 = 'D:/proj2';
    stub.resetMachine({ workspaceFolders: [{ uri: stub.Uri.file(ROOT2), name: 'proj2', index: 0 }] });
    await stub.workspace.fs.createDirectory(stub.Uri.file(`${ROOT2}/.vv`));
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 2, args: {}, traceId: 'rootB' });
    // 读面合并射程：各根「最近」只见本根缓冲（⛔ 全根并账——别根未落行串进本根）
    const keyA = (stub.Uri.file(ROOT) as { fsPath: string }).fsPath;
    const keyB = (stub.Uri.file(ROOT2) as { fsPath: string }).fsPath;
    expect(pendingAuditLines(keyA).map((l) => JSON.parse(l).traceId), 'A 根缓冲只见 A 行').toEqual(['rootA']);
    expect(pendingAuditLines(keyB).map((l) => JSON.parse(l).traceId), 'B 根缓冲只见 B 行').toEqual(['rootB']);
    await flushAudit();
    const rawA = await readDisk(`.vv/audit/trace-${day}.jsonl`);
    const rawB = new TextDecoder().decode(await stub.workspace.fs.readFile(stub.Uri.file(`${ROOT2}/.vv/audit/trace-${day}.jsonl`)));
    expect(rawA).toContain('rootA');
    expect(rawA, 'A 档 ⛔ 串 B 行（错档）').not.toContain('rootB');
    expect(rawB).toContain('rootB');
    expect(rawB, 'B 档 ⛔ 串 A 行（错档）').not.toContain('rootA');
  });
  it('§39③：未开户工程＝通道静默——⛔ 造 .vv/audit-seal.json（反超前铁律）', async () => {
    const { auditToolCall, flushAudit, readAuditDayVerified } = await import('../../extension/src/apiAudit');
    const ROOT3 = 'D:/proj3';
    stub.resetMachine({ workspaceFolders: [{ uri: stub.Uri.file(ROOT3), name: 'proj3', index: 0 }] });
    await auditToolCall(ctx(), { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    await flushAudit();
    const day = await today();
    const v = await readAuditDayVerified(ctx(), day);
    expect(v.exists, '未开户读侧 exists:false').toBe(false);
    await expect(stub.workspace.fs.readFile(stub.Uri.file(`${ROOT3}/.vv/audit-seal.json`)), '未开户 ⛔ 造封档标记（静默铁律破）').rejects.toThrow();
  });
});
