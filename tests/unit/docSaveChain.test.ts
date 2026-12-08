// @vitest-environment node
// ============================================================================
// R519（20 号档·2026-11-20）文档保存链两刀的判据：
//  · X18：DocApp 300ms debounce 摘除——UI 无 jsdom（本仓纪律：UI＝源码钉＋纯函数测），
//    钉「commit 即推」的立即形＋debounceRef 不复辟（病灶：窗内 Ctrl+S／热退出 backup／
//    窗内关页三张脸都读不到最后一笔＝丢笔画）。
//  · X19：真脏标全链——VvCircuitDocument.isDirty（旧 `!!(d as any).isDirty` 恒 false＝
//    openDocsSnapshot 那张脸永远说「没改」）。行为案：pushEdit 置脏 → save 清 →
//    saveAs 清 → revert 清 → backup ⛔ 清（热退出备份≠保存）→ snapshot 逐段断言。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/docsave';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'docsave', index: 0 }] });
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: 1,
});

const TOKEN = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() { /* 桩 */ } }) } as any;

describe('X18：DocApp commit 即推（debounce 摘除，源码钉）', () => {
  it('handleCommit＝立即 postMessage，debounceRef 不复辟，300ms 窗不复开', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/doc/DocApp.tsx'), 'utf8');
    // 立即形：handleCommit 那颗回调里直接推 edit（⛔ setTimeout 包一层）
    const m = src.match(/const handleCommit = useCallback\(([\s\S]{0,600}?)\}, \[bridge, setDirty\]\)/);
    expect(m, 'handleCommit 那颗 useCallback 要在（改名＝钉失效，跟着改钉）').toBeTruthy();
    expect(String(m?.[1]), 'commit 到推之间⛔ 还有异步窗').toMatch(/postMessage\(\{ vvh: 'doc', op: 'edit', docName: docNameRef\.current, baseRevision: docRevisionRef\.current, content: json \}\)/);
    expect(String(m?.[1]), '旧画布的迟到保存必须能宿主拒绝（只带正文＝外部编辑后被旧正文覆盖）').toContain('baseRevision: docRevisionRef.current');
    expect(String(m?.[1]), 'commit 即推的回路上⛔ setTimeout').not.toMatch(/setTimeout/);
    expect(src, 'debounceRef 复辟＝丢笔画三脸全部回归').not.toMatch(/debounceRef/);
    expect(src, '300ms 窗复开（改回 debounce）').not.toMatch(/, 300\)/);
  });

  it('webview 侧整链无「300ms 自动落盘」旧话——webview→宿主那颗线协议头注说「立即」', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/doc/DocApp.tsx'), 'utf8');
    expect(src, '线协议头注（X18 收口）').toMatch(/SandboxCanvas commit 一到\*\*立即\*\*推/);
    expect(src, '旧话「300ms 自动落盘」残留（会误导后来者把 debounce 加回去）').not.toMatch(/300ms/);
  });
});

describe('#100：外部正文重载只认当前文档，且保留部件源', () => {
  it('revert 带 docName 时先过滤异档；省略 siblings 时沿用当前清单；externalEdit 不冒充写失败', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/doc/DocApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const body = src.match(/if \(d\.op === 'init' \|\| d\.op === 'revert'\) \{([\s\S]*?)\n        \}\n        return;/)?.[1] ?? '';
    expect(body, 'init/revert 那颗块要在（改形状＝本钉跟着改）').not.toBe('');
    expect(body, '异档 revert 会盖掉当前画布（docName 是宿主定向重载的身份键）')
      .toContain("d.op === 'revert' && d.docName && d.docName !== docNameRef.current");
    expect(body, '定向正文重载省略 siblings＝保留当前部件源，⛔ 清成空表')
      .toContain("Array.isArray(d.siblings) ? d.siblings : d.op === 'revert' ? siblingsRef.current : []");
    expect(body, '宿主版本号必须先从消息读出（下一发 baseRevision 的真源）')
      .toContain("const revision = typeof d.revision === 'number' ? d.revision : 0;");
    expect(body, '读出的宿主版本号必须原样交给装盘器').toMatch(/applyDocDisk\(\{[^}]*\brevision\b[^}]*\}, siblings\)/);
    const apply = src.match(/const applyDocDisk = useCallback\(([\s\S]*?)\}, \[finishSave, setDirty\]\)/)?.[1] ?? '';
    expect(apply, '装盘器要把宿主版本号写进 DocPayload')
      .toMatch(/name: docName, content: d\.content \?\? '', revision,/);
    expect(body.match(/setSaveErr\(/g) ?? [], '只有写失败/坏信封两类能说「没保住」').toHaveLength(2);
    expect(body, 'AI 正常外部编辑不是写失败（externalEdit 不该触发红色丢失脸）')
      .not.toMatch(/setSaveErr\([^\n]*externalEdit/);
  });
});

describe('X19：真脏标全链（VvCircuitDocument.isDirty）', () => {  it('pushEdit 置脏 → save 清 → backup ⛔ 清 → saveAs 清 → 再脏 → revert 清；openDocsSnapshot 全程说真话', async () => {
    vscode.seedText(`${ROOT}/x.djs`, '{"cells":[]}');
    vscode.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: {} }));
    const ce = await import('../../extension/src/customEditors');
    const prov = new ce.VvDocProvider(ctx() as any);
    const doc = await prov.openCustomDocument(vscode.Uri.file(`${ROOT}/x.djs`));
    expect(doc.isDirty, '打开＝干净').toBe(false);
    // snapshot 零脏起点：trackOpenDoc 进册（VvDocProvider.resolveCustomEditor 的同款路）
    const track = ce.trackOpenDoc(doc);
    expect(ce.openDocsSnapshot()[0]?.dirty, '打开时 snapshot 说「没改」').toBe(false);

    // ① pushEdit 置脏（webview 推来新全量）
    doc.pushEdit('{"cells":[1]}', () => { /* 桩：fire 只进 VS Code 撤销栈，本格不量 */ });
    expect(doc.isDirty, 'pushEdit 后＝脏').toBe(true);
    expect(doc.content).toBe('{"cells":[1]}');
    expect(ce.openDocsSnapshot()[0]?.dirty, 'snapshot 要说「改过没存」（旧形恒 false＝X19 正身）').toBe(true);

    // ② save 清（真落盘才算干净）
    await prov.saveCustomDocument(doc, TOKEN);
    expect(doc.isDirty, 'save 后＝干净').toBe(false);
    expect(ce.openDocsSnapshot()[0]?.dirty, 'save 后 snapshot 说「干净」').toBe(false);
    expect(new TextDecoder().decode(vscode.state.files.get(vscode.Uri.file(`${ROOT}/x.djs`).path.toLowerCase())!),
      'save 落的正是画布那份').toBe('{"cells":[1]}');

    // ③ backup ⛔ 清（热退出备份≠保存——脏标说的是「对盘上那份改没改」，备份落的是别处）
    doc.pushEdit('{"cells":[2]}', () => { /* 桩 */ });
    expect(doc.isDirty).toBe(true);
    await prov.backupCustomDocument(doc, { destination: vscode.Uri.file(`${ROOT}/.vv/backup/x.djs`) } as any, TOKEN);
    expect(doc.isDirty, 'backup 后仍＝脏（热退出备份⛔ 等于保存）').toBe(true);

    // ④ saveAs 清（另存也是一次真落盘）
    await prov.saveCustomDocumentAs(doc, vscode.Uri.file(`${ROOT}/y.djs`), TOKEN);
    expect(doc.isDirty, 'saveAs 后＝干净').toBe(false);

    // ⑤ 再脏 → revert 清（回到盘上那份＝干净）
    doc.pushEdit('{"cells":[3]}', () => { /* 桩 */ });
    expect(doc.isDirty).toBe(true);
    await prov.revertCustomDocument(doc, TOKEN);
    expect(doc.isDirty, 'revert 后＝干净').toBe(false);
    expect(doc.content, 'revert 回到盘上那份（save 落过的 cells:[1]）').toBe('{"cells":[1]}');

    track.dispose();
    expect(ce.openDocsSnapshot().length, 'dispose 后出册（⛔ 恒驻）').toBe(0);
  });
});

describe('UI-PENDING-61-2：扩展壳保存回执（DocApp 才能摘 ● / 允许关闭）', () => {
  it('saved 回执以当前字节数为准——保存途中再画一笔，旧回执不许清脏标', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/doc/DocApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const body = src.match(/if \(d\.op === 'saved'\) \{([\s\S]*?)\n        \}\n        if \(d\.op === 'bindingsWriteFailed'\)/)?.[1] ?? '';
    expect(body, 'saved 分支要在（改名＝本钉跟着改）').not.toBe('');
    expect(body, '旧回执（bytes≠当前画布）必须保留脏标').toContain('bytes === currentBytes');
    expect(body, '旧回执只许把 pending 收成 false').toContain('finishSave(false)');
    expect(body, '旧形「pending 匹配就清脏」不许回潮').not.toContain('d.revision === p.revision');
  });

  it('saveCustomDocument 写盘后推 saved（revision＋bytes 与正文同源）', async () => {
    vscode.seedText(`${ROOT}/x.djs`, '{"cells":[]}');
    const ce = await import('../../extension/src/customEditors');
    const prov = new ce.VvDocProvider(ctx() as any);
    const doc = new ce.VvCircuitDocument(vscode.Uri.file(`${ROOT}/x.djs`), '{"cells":[1]}');
    const sent: any[] = [];
    doc.panel = { webview: { postMessage: async (m: any) => { sent.push(m); return true; } } } as any;

    await prov.saveCustomDocument(doc, TOKEN);

    expect(sent, '保存成功必须有一声 saved（旧形⛔ 回执＝● 永远摘不掉）').toContainEqual({
      vvh: 'doc', op: 'saved', docName: 'x.djs', revision: 0,
      bytes: new TextEncoder().encode('{"cells":[1]}').length,
    });
  });

  it('revert 推进 revision（旧画布的 baseRevision 从此对不上）', async () => {
    vscode.seedText(`${ROOT}/x.djs`, '{"cells":[9]}');
    const ce = await import('../../extension/src/customEditors');
    const doc = new ce.VvCircuitDocument(vscode.Uri.file(`${ROOT}/x.djs`), '{"cells":[]}');
    const sent: any[] = [];
    doc.panel = { webview: { postMessage: async (m: any) => { sent.push(m); return true; } } } as any;

    await ce.revertDocFromDisk(ctx() as any, doc);

    expect(doc.revision, 'revert 后版本前进').toBe(1);
    expect(sent[0], 'revert 信封带新版本').toMatchObject({ vvh: 'doc', op: 'revert', revision: 1, content: '{"cells":[9]}' });
  });
});
