/**
 * R476 · 「资源管理器不屏蔽文件」补漏的成对钉。
 *
 * R474 把写面闸的**名册**从扫描排除尺换成完整性集（只 .git/.vv），但漏了四处**自己内联抄的
 * 旧判据**：桌面 write_text_at、扩展 assertSourceWriteTarget、两壳 restoreSnapshot。结果
 * fs.writeTextFile / fs.appendTextFile 到 .github/ci.yml、.vscode/settings.json、
 * node_modules/… 仍被拒，用户复测「还是打不开一些文件」正身。
 *
 * 本尺三层：① 源码钉（四处不再出现旧尺、且都挂新闸）；② 纯判据钉（放行/拦的形状）；
 * ③ 真行为钉（走 handleMcpLine 真打，⛔ 只读源码自证）。另钉「扫描尺仍保留」防误删清单性能语义。
 */
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { integrityDirHit, INTEGRITY_DIRS } from '../../shared/projectScan';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

describe('R476 · 写面/回退闸两壳同尺（完整性集）', () => {
  it('四处旧尺漏网已收口，且都挂上共享新闸', () => {
    const proto = read('src-tauri/src/protocol.rs');
    const tfs = read('extension/src/toolsFs.ts');
    const rrs = read('src-tauri/src/rollback.rs');
    const rts = read('extension/src/rollback.ts');

    const i = proto.indexOf('pub(crate) fn write_text_at');
    expect(i, 'write_text_at 不在').toBeGreaterThan(0);
    const wbody = proto.slice(i, i + 2400);
    expect(wbody, '桌面写正文仍在用旧扫描尺＝.github/.vscode 又被屏蔽回去了')
      .not.toContain('is_excluded_dir_name');
    expect(wbody, '要挂共享完整性闸').toContain('refuse_excluded_dirs(rel, label, "写", false)?');

    const j = tfs.indexOf('function assertSourceWriteTarget');
    expect(j, 'assertSourceWriteTarget 不在').toBeGreaterThan(0);
    const tbody = tfs.slice(j, j + 2000);
    expect(tbody, '扩展写正文/追加仍在用旧扫描尺＝两壳分家回归')
      .not.toContain('isExcludedDirName');
    expect(tbody, '要挂 integrityDirHit').toContain('integrityDirHit(rel, false)');

    expect(rrs, '桌面回退仍在用旧尺＝能写能留版却退不回来').not.toContain('is_excluded_dir_name');
    expect(rrs).toContain('refuse_excluded_dirs(rel, "restoreSnapshot", "退", false)?');
    expect(rts, '扩展回退仍在用旧尺').not.toContain('isExcludedDirName');
    expect(rts).toContain('integrityDirHit(rel, false)');
  });

  it('两壳 INTEGRITY_DIRS 名册逐字同值，扫描尺仍原样保留', () => {
    const proto = read('src-tauri/src/protocol.rs');
    expect(INTEGRITY_DIRS).toEqual(['.git', '.vv']);
    expect(proto).toContain('const INTEGRITY_DIRS: [&str; 2] = [".git", ".vv"]');
    // 扫描/搜索是清单性能语义，⛔ 跟着写面一起被删（R474 明定两尺分家）
    expect(proto, '扫描尺正本被摘＝模块树/编译闭包的排除语义没了').toContain('pub(crate) fn is_excluded_dir_name');
    expect(read('extension/src/verilogDomain.ts')).toContain('isExcludedDirName');
    expect(read('extension/src/toolsDomain.ts')).toContain('isExcludedDirName');
  });

  it('纯判据：依赖目录/点开头目录放行，只有 .git/.vv 拦', () => {
    for (const rel of ['.github/ci.yml', '.vscode/settings.json', 'node_modules/x/a.v', 'dist/out.v', 'target/x.v', 'src/a.v']) {
      expect(integrityDirHit(rel, false), `${rel} 该放行`).toBeNull();
    }
    expect(integrityDirHit('.git/config', false)).toBe('.git');
    expect(integrityDirHit('.vv/audit/2026.jsonl', false)).toBe('.vv');
    // withTail=false＝尾段是文件名不查；withTail=true＝末段也可能是目录
    expect(integrityDirHit('.vv', false), '单段当文件名＝不查').toBeNull();
    expect(integrityDirHit('.vv', true), '单段当目录＝拦').toBe('.vv');
  });
});

// ── 真行为钉：走活编辑器桥真打（⛔ 只读源码自证） ──────────────────────────
type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  (await import('../../extension/src/toolsFs')).registerFilesystemTools();
  (await import('../../extension/src/toolsDomain')).registerDomainTools();
  (await import('../../extension/src/dispatch')).registerRpcTools();
});
const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
  globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
  extensionMode: 1,
});
async function line(req: unknown): Promise<any> {
  const { handleMcpLine } = await import('../../extension/src/mcpBridge');
  return JSON.parse(await handleMcpLine(ctx() as any, JSON.stringify(req)));
}

describe('R476 · 真打：写正文到依赖/点开头目录放行，完整性目录仍拦', () => {
  it('fs.writeTextFile 写 .github/ci.yml 放行（旧尺漏网自证：改回 isExcludedDirName 本格红）', async () => {
    vscode.seedText('D:/p/.github/ci.yml', 'name: old\n');
    vscode.state.modalChoice = '允许';
    const r = await line({ id: 1, tool: 'fs.writeTextFile', args: { uri: '.github/ci.yml', content: 'name: ci\n', overwrite: true } });
    expect(r.ok, `R476 该放行（旧形被「被跳过的目录」拒）：${JSON.stringify(r).slice(0, 220)}`).toBe(true);
  });

  it('fs.appendTextFile 写 .vscode/settings.json 放行（共用同一颗射程判定）', async () => {
    vscode.seedText('D:/p/.vscode/settings.json', '{}\n');
    vscode.state.modalChoice = '允许';
    const r = await line({ id: 2, tool: 'fs.appendTextFile', args: { uri: '.vscode/settings.json', content: '// note\n' } });
    expect(r.ok, `R476 该放行：${JSON.stringify(r).slice(0, 220)}`).toBe(true);
  });

  it('对照：.git/config 仍按 R474 完整性裁决拦，文案点名完整性目录', async () => {
    vscode.seedText('D:/p/.git/config', '[core]\n');
    vscode.state.modalChoice = '允许';
    const r = await line({ id: 3, tool: 'fs.writeTextFile', args: { uri: '.git/config', content: 'evil', overwrite: true } });
    expect(r.ok, '.git 竟放行＝完整性裁决失守').toBe(false);
    expect(r.code).toBe('BAD_REQUEST');
    expect(String(r.message), '文案要说完整性目录').toContain('完整性目录');
  });
});
