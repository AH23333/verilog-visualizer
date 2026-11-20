// @vitest-environment node
// ============================================================================
// R520（21 号档·2026-11-20）UI 面两颗 P2 的判据：
//  · W1：DocApp onMessage 的 bindingsWritten 分支此前落在 vvh==='doc' 块的 return 之后＝
//    死代码（clearAutoHits 全仓唯一调用点永不可达）——「写全配置」宿主写表成功、画布提示条
//    常驻不灭。钉：分支进块＋清账调用恰一次＋块外死形不复辟。
//  · W2：VS Code 壳快照退回后画布不说真话——restoreSnapshot 只写盘，openWith 对已开画布
//    只 reveal 不重推。修向：dispatch 'restoreSnapshot' 臂写盘后走 revert 通道
//    （revertOpenDocByRel）拉回已开同名画布。行为案：命中活画布→读盘→revert 信封（带
//    docName）＋脏标清；没开的静默空转。接线钉：dispatch 那臂在写盘之后、回包之前接线。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r520doc';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r520doc', index: 0 }] });
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: 1,
});

const TOKEN = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() { /* 桩 */ } }) } as any;

/** 源码钉防注释逃逸：先剥行注释再钉（变异验证实证：调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');

describe('W1：bindingsWritten 回执分支活进 doc 块（源码钉）', () => {
  it('分支在 vvh===\'doc\' 块内、clearAutoHits 恰一次调用、块外死形不复辟', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/doc/DocApp.tsx'), 'utf8');
    // doc 块整段（块内分支的 return 是 10 空格缩进，块收口的 return 是 8 空格——非贪婪停在收口）
    const block = src.match(/if \(d\.vvh === 'doc'\) \{([\s\S]*?)\n        return;\n      \}/);
    expect(block, 'vvh===\'doc\' 块形状变了（钉跟着改，别把块收口的 return 挪丢）').toBeTruthy();
    const body = String(block?.[1]);
    expect(body, 'bindingsWritten 分支要在 doc 块内（W1 正身：块内才收得到宿主那颗成功回执）')
      .toMatch(/if \(d\.op === 'bindingsWritten'\) \{ clearAutoHits\(\); return; \}/);
    expect(src, '块外死形复辟＝clearAutoHits 又变永不可达，提示条常驻病回归')
      .not.toMatch(/d\.vvh === 'doc' && d\.op === 'bindingsWritten'/);
    expect(src.match(/clearAutoHits\(\)/g)?.length, 'clearAutoHits 恰一次调用（回执分支只清一次账）').toBe(1);
    expect(src, 'import 还在（摘了调用留着 import＝编译红线；摘了 import＝清账失主）')
      .toMatch(/import \{[^}]*clearAutoHits[^}]*\} from '\.\.\/lib\/gateSystem'/);
  });
});

describe('W2：快照退回后已开画布拉回盘上真值（revert 通道）', () => {
  it('revertOpenDocByRel 命中同名活画布：读盘→revert 信封带 docName＋content＋siblings→脏标清；名字对不上静默空转', async () => {
    vscode.seedText(`${ROOT}/x.djs`, '{"cells":[]}');
    vscode.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: {} }));
    const ce = await import('../../extension/src/customEditors');
    const prov = new ce.VvDocProvider(ctx() as any);
    const doc = await prov.openCustomDocument(vscode.Uri.file(`${ROOT}/x.djs`));
    const track = ce.trackOpenDoc(doc);
    // 画布上有未存笔触（X18：commit 即推 ⇒ document.content 已是最新、isDirty=true）
    doc.pushEdit('{"cells":[9]}', () => { /* 桩：fire 只进 VS Code 撤销栈，本格不量 */ });
    expect(doc.isDirty, '退回前＝脏（有未存笔触）').toBe(true);
    // 快照退回落盘（rollback.restoreSnapshot 的净效果）：盘上换回旧版
    vscode.seedText(`${ROOT}/x.djs`, '{"cells":["restored"]}');
    // 画布侧假 panel 收推送（resolveCustomEditor 挂真 panel 的替身）
    const pushed: any[] = [];
    doc.panel = { webview: { postMessage: (m: any) => { pushed.push(m); return Promise.resolve(true); } } } as any;

    const n = await ce.revertOpenDocByRel(ctx() as any, 'x.djs');
    expect(n, '命中一颗活画布').toBe(1);
    expect(doc.content, 'document.content 回到盘上退回版（旧形停在那份没退回的）').toBe('{"cells":["restored"]}');
    expect(doc.isDirty, '画布与盘同步＝干净').toBe(false);
    expect(pushed.length, '推了恰好一颗 revert 信封').toBe(1);
    expect(pushed[0]?.vvh).toBe('doc');
    expect(pushed[0]?.op).toBe('revert');
    expect(pushed[0]?.docName, '信封带 docName（webview 那侧兜底是 circuit.djs，不带＝docNameRef 被盖错档）').toBe('x.djs');
    expect(pushed[0]?.content).toBe('{"cells":["restored"]}');
    expect(Array.isArray(pushed[0]?.siblings), '信封带 siblings（部件源跟着盘上真值重挂）').toBe(true);

    // 名字对不上＝静默空转（盘已是真相，没有画布需要拉回；⛔ 抛错拦回包）
    expect(await ce.revertOpenDocByRel(ctx() as any, 'y.djs'), '没开的文档零推送').toBe(0);
    expect(pushed.length, '空转不多推').toBe(1);

    // 同一颗本体：CustomDocument 契约的 revert 推同一封信封（两脸一张信封，⛔ 两份）
    doc.pushEdit('{"cells":[10]}', () => { /* 桩 */ });
    expect(doc.isDirty).toBe(true);
    vscode.seedText(`${ROOT}/x.djs`, '{"cells":["restored2"]}');
    await prov.revertCustomDocument(doc, TOKEN);
    expect(pushed[1]?.op, '契约面 revert 走同一颗本体').toBe('revert');
    expect(pushed[1]?.docName, '契约面信封同样带 docName').toBe('x.djs');
    expect(doc.content, '契约面同样回到盘上真值').toBe('{"cells":["restored2"]}');
    expect(doc.isDirty).toBe(false);

    track.dispose();
  });
});

describe('W2：dispatch 接线钉（restoreSnapshot 臂走 revert 通道）', () => {
  it("case 'restoreSnapshot'：写盘在先、revertOpenDocByRel 接在回包之前", () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../extension/src/dispatch.ts'), 'utf8');
    const arm = src.match(/case 'restoreSnapshot': \{([\s\S]*?)\n    \}/);
    expect(arm, "case 'restoreSnapshot' 臂形状变了（钉跟着改）").toBeTruthy();
    const body = noLineComments(String(arm?.[1]));
    expect(body, '先写盘（rollback.restoreSnapshot 本体）').toMatch(/await restoreSnapshot\(projectRoot\(context\)/);
    expect(body, '写盘后把已开画布拉回盘上真值（W2 正身：漏了这行＝画布停旧文）').toMatch(/revertOpenDocByRel\(context, restored\.path\)/);
    expect(body, '回包照原样交回 restoreSnapshot 的结果（拉回动作不吞回包）').toMatch(/return restored;/);
    const iWrite = body.indexOf('await restoreSnapshot(');
    const iRevert = body.indexOf('revertOpenDocByRel(');
    const iReturn = body.indexOf('return restored;');
    expect(iWrite, '写盘先于拉回（先有盘上真值才谈得上拉回）').toBeLessThan(iRevert);
    expect(iRevert, '拉回先于回包（回包一到 onRestored 就走 openDoc reveal，晚推＝屏幕闪旧文）').toBeLessThan(iReturn);
  });
});
