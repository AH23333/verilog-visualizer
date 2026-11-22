// @vitest-environment node
// ============================================================================
// R521（22 号档·components-search-engine）五颗 P2 的前端判据——宿主侧 G1/G2 两颗的
// 行为案在 src-tauri/src/search.rs（cargo：read-only 注入写炸折 Ok 信封＋撤销射程；
// Latin-1 档跳读⛔ lossy 毁档），本册只钉前端半边：
//  · G1：SearchView 吃 Ok 信封（truncatedReason==="error"）——点名失败档＋撤销照挂
//    （pushReplaceUndo 在前）＋照旧重搜；desktop.ts 契约补 failedFile/failedReason。
//  · G5：行内改名只收叶子名——铅笔塞 baseName（负钉：全路径复辟）＋
//    handleFileRenameCommit 剥路径段（负钉：dir + '/' + name 全路径再嵌）。
//  · G6：重建失败闭合——行为案（reconfigureCell→null：菜单臂念「保持原样」⛔ 念成功
//    toast；success 对照）＋reconfigureCell 失败回灌源码钉（spawn→null→addCell(old)
//    三序，⛔ commit）＋applyBusDialog 验空。
//  · G11：捕获态随 dockview 面板失活退场——onDidVisibilityChange/onDidActiveChange
//    双闸（背景页 window 级 keydown capture 抢所有键的病）。
// ============================================================================
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildCellMenuItems } from '../../src/lib/sandboxCellMenu';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
/** 源码钉防注释逃逸：先剥行注释再钉（R520 教训——调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');

describe('G1：替换半途写炸折进 Ok 信封（前端吃信封）', () => {
  it('SearchView：error 分支点名失败档＋撤销先挂＋重搜在后；desktop.ts 契约带 failedFile/failedReason', () => {
    const src = noLineComments(read('../../src/app/SearchView.tsx'));
    expect(src, 'error 信封分支在场（⛔ 只把错误串当失败：已换的 N-1 档是真换了）')
      .toMatch(/truncatedReason === 'error'/);
    expect(src, '点名炸的那颗＋宿主原话照递（G1 信封三字段的前端消费）')
      .toMatch(/file: r\.failedFile \?\? '', reason: r\.failedReason \?\? '', m: r\.filesChanged, n: r\.replacements/);
    const undo = src.indexOf("pushReplaceUndo({ kind: 'host'");
    const err = src.indexOf("truncatedReason === 'error'");
    const rerun = src.indexOf('run(session.query, session.opts)', err);
    expect(undo, 'pushReplaceUndo 在场').toBeGreaterThanOrEqual(0);
    expect(err, 'error 分支在场').toBeGreaterThanOrEqual(0);
    expect(rerun, '替换后重搜在场（陈旧清单⛔ 继续可点单换）').toBeGreaterThanOrEqual(0);
    expect(undo, '撤销台账先挂再上屏（信封失败也要退得回）').toBeLessThan(err);
    expect(err, '重搜在信封处理之后').toBeLessThan(rerun);

    const contract = noLineComments(read('../../src/lib/host/desktop.ts'));
    expect(contract, 'ReplaceReceipt 契约带 failedFile').toMatch(/failedFile: string \| null;/);
    expect(contract, 'ReplaceReceipt 契约带 failedReason').toMatch(/failedReason: string \| null;/);
  });
});

describe('G5：行内改名只收叶子名', () => {
  it('铅笔塞 baseName（负钉：全路径复辟）；handleFileRenameCommit 剥路径段（负钉：dir + name 再嵌）', () => {
    const tree = noLineComments(read('../../src/components/SandboxFileTree.tsx'));
    expect(tree, '铅笔塞叶子名（子文件夹档一开铅笔⛔ 闪现整条路径）')
      .toMatch(/setLocalRename\(\{ key: f\.id, value: baseName\(f\.name\) \}\)/);
    expect(tree, '铅笔全路径形复辟＝blur 未改提交也会多嵌一层目录')
      .not.toMatch(/setLocalRename\(\{ key: f\.id, value: f\.name \}\)/);

    const canvas = noLineComments(read('../../src/components/SandboxCanvas.tsx'));
    expect(canvas, '手输路径段剥掉（sub/叶名 blur＝⛔ sub/sub/叶名 套娃）')
      .toMatch(/const leaf = name\.split\('\/'\)\.pop\(\) \|\| name;/);
    expect(canvas, '目录归属仍由 dirOf 单一主人拼')
      .toMatch(/sandboxStore\.rename\(tgt\.key, dir \? dir \+ '\/' \+ leaf : leaf\)/);
    expect(canvas, '旧形全路径再嵌复辟').not.toMatch(/dir \+ '\/' \+ name/);
  });
});

describe('G6：重建失败闭合（行为案）', () => {
  const makeCtx = (reconf: (id: string, extra: Record<string, unknown>) => unknown) => {
    const toasts: string[] = [];
    const noop = () => { /* 桩 */ };
    const ctx = {
      cell: { get: (k: string) => (k === 'bits' ? 1 : k === 'initial' ? 'x' : undefined) },
      cellId: 'c1', type: 'Dff', multi: false, selCount: 1, paper: null,
      scopeToClicked: noop, deleteSelection: noop, copySelection: noop, duplicateSelection: noop,
      rotateSelection: noop, flipSelection: noop, alignSelection: noop, distributeSelection: noop,
      bringToFront: noop, selectAll: noop, setProp: noop, reconfigureCell: reconf,
      resetIoOutput: noop, showToast: (m: string) => toasts.push(m), ensureSimRunning: noop,
      commit: noop, openDffPorts: noop, openFsm: noop, openBusDlg: noop, openMemView: noop,
      openMemPorts: noop, openInner: noop, openRebind: noop, startNoteEdit: noop, saveSubAsPart: noop,
    } as never as Parameters<typeof buildCellMenuItems>[0];
    return { ctx, toasts };
  };
  const dffBitWidthItem = (ctx: Parameters<typeof buildCellMenuItems>[0]) =>
    buildCellMenuItems(ctx).find((i) => i.id === 'bit-width');

  it('reconfigureCell 返回 null：念「保持原样」，⛔ 照念成功 toast', () => {
    const { ctx, toasts } = makeCtx(() => null);
    const item = dffBitWidthItem(ctx);
    expect(item?.input, 'Dff 位宽菜单臂在场').toBeTruthy();
    item!.input!.onCommit('4');
    expect(toasts.join('\n'), '失败要说失败的话').toContain('重建失败：器件保持原样');
    expect(toasts.join('\n'), '⛔ 假装成功念旧 toast').not.toContain('触发器已重建');
  });

  it('success 对照：真重建后照念成功 toast', () => {
    const { ctx, toasts } = makeCtx(() => ({ id: 'c1' }));
    const item = dffBitWidthItem(ctx);
    item!.input!.onCommit('4');
    expect(toasts.join('\n'), '成功形不受扰').toContain('触发器已重建为 4 位');
    expect(toasts.join('\n')).not.toContain('重建失败');
  });
});

describe('G6：reconfigureCell 失败回灌（源码钉）', () => {
  it('spawn→null→addCell(old) 三序，回灌分支⛔ commit；applyBusDialog 验空', () => {
    const src = noLineComments(read('../../src/components/SandboxCanvas.tsx'));
    const spawn = src.indexOf('const cell = spawnCell(type, pos.x, pos.y, String(snapshot.id), merged);');
    const fail = src.indexOf('if (!cell) {');
    expect(spawn, 'spawnCell 在场').toBeGreaterThanOrEqual(0);
    expect(fail, '失败分支在场').toBeGreaterThanOrEqual(0);
    expect(spawn, '先 spawn 后判空').toBeLessThan(fail);
    const retNull = src.indexOf('return null;', fail);
    expect(retNull, '失败分支收口 return null').toBeGreaterThan(fail);
    const branch = src.slice(fail, retNull);
    expect(branch, '老器件原样放回（⛔ 图上消失＝用户工作丢失）').toContain('paper.model.addCell(old);');
    expect(branch, '刚摘的连线按 linkSpecs 接回').toContain('new digitaljs.cells.Wire(wireArgs)');
    expect(branch, '失败态从未上盘——⛔ commit（盘上没有「消失」这态）').not.toContain('commitRef.current()');
    expect(src.indexOf('paper.model.addCell(old);'), '回灌在判空之后')
      .toBeGreaterThan(fail);

    expect(src, '位宽方案弹窗也验空（⛔ 不看回值照念方案）')
      .toMatch(/const rebuilt = reconfigureCell\(busDlg\.cellId, \{ groups \}\);/);
    expect(src, '验空后念「保持原样」').toMatch(/if \(!rebuilt\) \{/);
  });
});

describe('G11：捕获态随 dockview 面板失活退场（源码钉）', () => {
  it('props 不再弃用＋visibility/active 双闸＋退场清账', () => {
    const src = noLineComments(read('../../src/app/KeybindingsView.tsx'));
    expect(src, '_props 弃用形复辟＝双闸失主').not.toMatch(/_props: IDockviewPanelProps/);
    // F12／U11：props 改可选（Partial＋默认空对象）＝同一颗主人组件两副脸——dockview 开格形有 api、
    //   设置壳第九族嵌入形没有。⛔ 回到写死必填形（嵌入方递不进去＝两脸又得各写一套实现）。
    expect(src, '面板 props 接进来（可选形＝嵌入形也走这颗）').toMatch(/function KeybindingsView\(props: Partial<IDockviewPanelProps> = \{\}\)/);
    expect(src, '切走 tab＝visibility 闸').toMatch(/api\.onDidVisibilityChange\(\(e\) => \{ if \(!e\.isVisible\) exit\(\); \}\)/);
    expect(src, '同组点到邻面板＝active 闸').toMatch(/api\.onDidActiveChange\(\(e\) => \{ if \(!e\.isActive\) exit\(\); \}\)/);
    // 嵌入形那一档的出口要有主人：api 缺席＝整棵卸载收捕获态，⛔ 让"没 api"偷偷变成"没人清"或当场炸。
    expect(src, 'api 缺席那档显式让路').toMatch(/const api = props\.api;\s*if \(!api\) return;/);
    expect(src, '退＝清捕获与错误提示（⛔ 留半张脸）').toMatch(/const exit = \(\) => \{ setCaptureFor\(null\); setCaptureErr\(null\); \};/);
    expect(src, '订阅随 effect 卸载').toMatch(/dVis\.dispose\(\); dAct\.dispose\(\)/);
  });
});
