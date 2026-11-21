// @vitest-environment node
// ============================================================================
// R527（20 号档·2026-11-21）「生命周期与回执小刀批」判据（X2/X10/X11/X12/X13）：
//  · X2：importLegacyData 的扩展名判定把数字尾段（`adder.2`）当「已有扩展名」
//    ——原样落盘不带 .v（打不开）。修法＝正则收紧（扩展名首字符须字母），
//    `adder.2`→`adder.2.v`；`top.v`/`a.b2` 照旧原样。
//  · X10：编译泵三个 void 调用点（watcher 改盘臂/保存臂/画布 ready 补推臂）
//    无 .catch——ensurePanel 造板失败＝unhandledRejection 零感知。修法＝逐颗补
//    .catch 上脸（toolErrText 拼因）。
//  · X11：deactivate 空体——内存审计缓冲（30 行/5s）关窗即丢（「写了没留证」）。
//    修法＝deactivate 返回 flushAudit 的 thenable（宿主会等＝写入窗口争取到）。
//  · X12：树拖拽移动 moveDropped 静默吞败——OS 拖 3 文件全失败＝屏幕零反应。
//    修法＝失败计数＋全败专句（参照 doImport 零写入专句）、部分败附尾注。
//  · X13：verilogViz.auditFlush 代码注册而 manifest 缺登——命令面板永远找不到
//    （sys.selfCheck 还提示用户去搜它）。修法＝commands 补条＋nls 双语三向。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r527';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const PROD = 1;   // 与 vscode.ExtensionMode.Production 同值

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');
/** 剥注释后只咬可执行码（a11ySurface.test.ts 同款两 replace 法）。 */
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: PROD,
});

/** 起一次宿主＋放干装载（r526treeNavBatch 同款）。 */
async function boot(opts: { folders?: string[], seed?: Record<string, string> } = {}) {
  process.env.VV_MCP = 'off';   // 台架⛔ 碰真命名管道
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    workspaceFolders: (opts.folders ?? [ROOT]).map((f, i) => ({ uri: vscode.Uri.file(f), name: f, index: i })),
  });
  for (const [p, text] of Object.entries(opts.seed || {})) vscode.seedText(p, text);
  ext.activate(ctx() as any);
  await new Promise((r) => setTimeout(r, 0));   // wirePanel 的装载 IIFE 放干
  return ext;
}

describe('X2：importLegacyData 扩展名判定——数字尾段⛔ 冒充扩展名', () => {
  it('adder.2 补成 adder.2.v 落盘；真扩展名（top.v/a.b2）照旧原样', async () => {
    await boot();
    vscode.state.modalChoice = '允许';        // 这颗要点头（闸④），snapshotSeams 同口径
    const { dispatch } = await import('../../extension/src/dispatch');
    const written = await dispatch(ctx() as any, 'importLegacyData', {
      items: [
        { name: 'adder.2', content: 'module adder2; endmodule', key: 'k1' },
        { name: 'top.v', content: 'module top; endmodule', key: 'k2' },
        { name: 'a.b2', content: 'module ab2; endmodule', key: 'k3' },
      ],
    }) as string[];
    expect(written, '旧形＝["adder.2","top.v","a.b2"]——数字尾段被当扩展名，落盘不带 .v 打不开').toEqual(['adder.2.v', 'top.v', 'a.b2']);
  });
});

describe('X10：编译泵三个 void 调用点补 .catch（⛔ unhandledRejection 零感知）', () => {
  it('watcher 改盘臂/保存臂/画布 ready 补推臂各挂 .catch，失败经 toolErrText 上脸', () => {
    const src = stripComments(read('extension/src/extension.ts'));
    expect(src, 'watcher 改盘臂（旧形裸 void）').toContain('void recompileOnExternalChange(context, uri, ensurePanel).catch(');
    expect(src, '保存臂（旧形裸 void）').toContain('void recompileOnSave(context, doc, ensurePanel).catch(');
    expect(src, '画布 ready 补推臂（旧形裸 void）').toContain('void flushPendingCompile(context, panel).catch(');
    expect(src.split("t('自动重编译失败：{err}'").length - 1, '重编译两臂共用一颗键＝出现两次').toBe(2);
    expect(src, '补推臂自己的键').toContain("t('补推挂起的编译单失败：{err}'");
    expect(src.split('toolErrText(e)').length - 1, '三臂 catch 都经 toolErrText 拼因（⛔ 裸 String）').toBeGreaterThanOrEqual(3);
  });
});

describe('X11：deactivate 催落内存审计缓冲（旧行＝空体关窗丢账）', () => {
  it('缓冲里的审计行在 deactivate 那一刻落盘——返回值＝催落的行数', async () => {
    const ROOT11 = 'D:/r527x11';
    const KEY_PATH = 'D:/r527mac/audit-mac.key';
    process.env.VV_AUDIT_MAC_KEY = KEY_PATH;
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT11), name: 'r527x11', index: 0 }] });
    // 钥匙档写**原始 32 字节**（auditMacChain 同款：随机字节过文本编码不还原）。
    await vscode.workspace.fs.writeFile(vscode.Uri.file(KEY_PATH), crypto.randomBytes(32));
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(`${ROOT11}/.vv`));
    const { __resetAuditForTest, auditToolCall, auditDay } = await import('../../extension/src/apiAudit');
    __resetAuditForTest();
    const ctx11 = { subscriptions: [] as any[], extensionUri: vscode.Uri.file(EXT_DIR), globalStorageUri: vscode.Uri.file(GLOBAL_HOME) };
    await auditToolCall(ctx11 as any, { tool: 'res.ping', ref: 'res.ping', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 1, args: {} });
    const traceKeys = () => [...vscode.state.files.keys()].filter((k: string) => k.includes('/.vv/audit/trace-'));
    expect(traceKeys(), '还在缓冲里（30 行/5s 阈值未到）——盘上无档').toEqual([]);
    const ext = await import('../../extension/src/extension');
    const flushed = await (ext.deactivate() as any);
    expect(flushed, 'deactivate 催落的那一批＝1 行').toBe(1);
    const keys = traceKeys();
    expect(keys, '关窗那一刻账已落盘（旧空体＝这行蒸发）').toHaveLength(1);
    const raw = new TextDecoder().decode(vscode.state.files.get(keys[0]) ?? new Uint8Array());
    expect(raw, '落的就是缓冲里那颗 res.ping').toContain('res.ping');
    // 「日档」住在档名上（apiAudit `trace-${auditDay()}.jsonl`＝本地日）；行的 ts 是 UTC ISO——
    // 00:00-08:00（GMT+8）窗内 UTC 仍是昨日，旧断言拿本地日去 includes UTC 串必红
    // （R533 顺手修：跨午夜跑套件的预存假红，与本批改动无关）。
    expect(keys[0], '落在今天的日档（档名＝本地日）').toContain(`trace-${await auditDay()}.jsonl`);
  });
});

describe('X12：树拖拽移动失败⛔ 静默吞——计数＋全败专句＋部分败尾注', () => {
  it('moveDropped 失败计数留因；全败＝警示专句（参照 doImport 零写入专句）', () => {
    const src = stripComments(read('extension/src/extension.ts'));
    expect(src, 'catch 计数＋留因（旧形整颗吞）').toContain('catch (e) { failed++; lastErr = toolErrText(e); }');
    expect(src, '部分败尾注').toContain("t('；{count} 项移动失败：{err}', { count: failed, err: lastErr })");
    expect(src, '全败专句（旧形 moved=0 且 skipped=0＝零消息）').toContain("void vscode.window.showWarningMessage(t('没有移动任何项：{count} 项移动全失败：{err}', { count: failed, err: lastErr }))");
  });
});

describe('X13：verilogViz.auditFlush manifest 三向对账（旧缺登＝命令面板永远找不到）', () => {
  it('package.json 登记在场＋nls 双语各就位＋代码注册面在（登了没人执行也是谎）', () => {
    const pkg = JSON.parse(read('extension/package.json'));
    const cmd = (pkg.contributes.commands as any[]).find((c) => c.command === 'verilogViz.auditFlush');
    expect(cmd, 'manifest commands 登记在场（X13 正身：sys.selfCheck 提示用户去搜→查无此命令）').toBeTruthy();
    expect(cmd.title).toBe('%vv.cmd.verilogViz.auditFlush%');
    expect(cmd.category, '带 category＝命令面板按「Verilog Visualizer」聚得住').toBe('Verilog Visualizer');
    const nlsEn: Record<string, string> = JSON.parse(read('extension/package.nls.json'));
    const nlsZh: Record<string, string> = JSON.parse(read('extension/package.nls.zh-cn.json'));
    expect(nlsEn['vv.cmd.verilogViz.auditFlush'], '英文包').toBe('Flush Pending Audit Entries');
    expect(nlsZh['vv.cmd.verilogViz.auditFlush'], '中文包').toBe('催落待写审计账');
    expect(stripComments(read('extension/src/extension.ts')), '注册面在（另一半账）').toContain("registerCommand('verilogViz.auditFlush'");
  });
});
