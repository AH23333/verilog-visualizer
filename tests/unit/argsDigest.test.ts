import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// R218／#131：审计账本那颗 `argsDigest` 的底线——**形状可记，原值⛔**。
// 桌面壳（`src-tauri/src/audit.rs:71` 的 `digest_of`）本来就只记形状；扩展壳旧版最后一支把
// **非字符串标量**的原值写了进去（`number(1234567)`），而同一颗函数对字符串／对象都只记形状＝口径自相矛盾。
// 静态 import（vitest 会转译 .ts 且 `vscode` 早已别名到 `tests/unit/vscodeApiStub.ts`；
// ⚠ createRequire 绕过转译，拿 .ts 会当场炸——这颗文件第一次就是这么红的）。
import { digestOf } from '../../extension/src/apiAudit';

describe('R218／#131：argsDigest 只记形状（标量原值⛔ 进账）', () => {
  it('①正件：一颗⛔ 认识的形状照样交回串（⛔ 因为加了脱敏就交空＝账本整行没法读）', () => {
    const d = digestOf({ path: 'top/module.v', deep: true, bits: 8 });
    expect(typeof d).toBe('string');
    expect(d.length).toBeGreaterThan(0);
    expect(d).toContain('path');
    expect(d).toContain('deep');
  });

  it('②那颗 canary：数字与布尔的**原值**⛔ 出现在摘要里（这是本批修的那一维）', () => {
    const d = digestOf({ port: 1234567, flag: true, s: 'sk-secret-value' });
    expect(d, `账本里出现了原值：${d}`).not.toContain('1234567');
    expect(d).not.toContain('sk-secret-value');
    expect(d).not.toContain('true');   // 布尔交回 `boolean`，⛔ 连真假都说出去
    expect(d).toContain('number');
    expect(d).toContain('boolean');
  });

  it('⑥BigInt（R230／#131 尾）：只折量不到的那颗字节，**整行形状留着**——那颗键自己的形状也照旧交回', () => {
    const d = digestOf({ big: 987654321n, path: '电源.v' });
    expect(d, `BigInt 把整行折没了＝本批那一刀没落地：${d}`).not.toBe('unreadable');
    expect(d, `账本里出现了原值：${d}`).not.toContain('987654321');
    expect(d).toContain('big:bigint(9d)');            // 位数照旧可记（与 `number(10d)` 同一条轴）
    expect(d).toContain('path:string(8B)');           // 另一颗键的形状⛔ 被连坐（`电源.v`＝3+3+1+1＝8 个 UTF-8 字节，R221 那条单位修正）
    expect(d.endsWith('|?B'), `总字节量不到要说"量不到"，⛔ 报一个数冒充：${d}`).toBe(true);
  });

  it('⑦环状对象（`postMessage` 走 structured clone，环递得到）：同一维——那颗折成 `object(?)`，其余照旧', () => {
    const cyc: Record<string, unknown> = { name: 'tree' };
    cyc.self = cyc;                                   // 真环：JSON.stringify 必抛
    const d = digestOf({ cyc, keep: 42 });
    expect(d).not.toBe('unreadable');
    expect(d).toContain('cyc:object(?)');              // 折不动那颗就明说"不知道"，⛔ 猜规模
    expect(d).toContain('keep:number(2d)');
    expect(d.endsWith('|?B')).toBe(true);
  });

  it('⑧`unreadable` 那一支⛔ 因此变成死代码：取键值本身就抛（getter 炸）时仍走它，且那颗抛错的原话⛔ 落账', () => {
    const boom = { get bad(): string { throw new Error('SECRET-VALUE-IN-MESSAGE'); } };
    const d = digestOf(boom);
    expect(d, '兜底那一支还该管"连形状都取不到"的下落').toBe('unreadable');
    expect(d).not.toContain('SECRET-VALUE-IN-MESSAGE');
  });

  it('③位数那一维还得留得住（形状可记＝"这颗参数有多长"要说得出，否则脱敏脱成了瞎子）', () => {
    const short = digestOf({ n: 42 });
    const long = digestOf({ n: 1234567890 });
    expect(short).toContain('number(2d)');
    expect(long).toContain('number(10d)');
    expect(digestOf({ n: Infinity })).toContain('number(inf/nan)');
    expect(digestOf({ s: 'abc' })).toContain('string(3B)');
  });

  it('④新出现的类型走兜底那一支（⛔ 把值带进账，也⛔ 整颗抛）', () => {
    expect(digestOf({ weird: Symbol('secret-name') })).toContain('symbol');
    expect(digestOf({ u: undefined })).toBeTruthy();
    expect(digestOf('not-an-object').length).toBeGreaterThan(0);   // 顶层⛔ 对象也要交回形状串
    expect(digestOf([1, 2, 3])).toContain('array[3]');
  });

  it('⑤两壳那条底线要**同话**：桌面侧注释也写明只记形状（漂移了至少能被这两句读到）', () => {
    const rust = readFileSync('src-tauri/src/audit.rs', 'utf8');
    expect(rust).toContain('digest_of');
    expect(rust).toContain('⛔ 记原值');
    expect(rust).toContain('与扩展壳同底线');
  });

  it('⑥note 不截断（2026-11-07 行为差扫查）：长 note（>200）全量进账——桌面 audit.rs 无帽，旧形截 200＝长路径 grep 不到', async () => {
    // 账行真走一圈：auditToolCall → flush → 读档（stub 内存 fs；.vv 开户＝R190 同款夹具）
    const vscode = (await import('vscode')) as unknown as typeof import('./vscodeApiStub');
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
    vscode.seedText('D:/p/.vv/keep.txt', 'x');
    const { auditToolCall, flushAudit, __resetAuditForTest, auditDay } = await import('../../extension/src/apiAudit');
    __resetAuditForTest();
    const longNote = `工程外：D:/${'very-long-dir/'.repeat(20)}target.v`;   // 240+ 字（MAX_PATH 族）
    const ctx = { subscriptions: [] as unknown[], extensionUri: vscode.Uri.file('D:/x'), globalStorageUri: vscode.Uri.file('D:/g'), extensionMode: 1 };
    auditToolCall(ctx as never, { ref: 'fs.writeTextFile', subject: 'agent', verdict: 'approved', ms: 1, args: {}, note: longNote, traceId: 'abcd1234' });
    await new Promise((r) => setTimeout(r, 5));   // auditToolCall 是 fire-and-forget（vvReady await 在前）——先给事件循环一拍再 flush（extensionHost 同款先例）
    await flushAudit(ctx as never);
    const raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(`D:/p/.vv/audit/trace-${auditDay()}.jsonl`)));
    const line = JSON.parse(raw.trim().split('\n').pop() as string) as { note?: string };
    expect(line.note, `note 被截（桌面全量进账）：现读 ${(line.note ?? '').length} 字`).toBe(longNote);
    __resetAuditForTest();
  });
});
