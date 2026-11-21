// @vitest-environment node
// ============================================================================
// R522（22 号档·P3 批一「家族闸双标批」）前端判据——宿主侧 G3/G4 两颗的行为案在
// src-tauri/src/{snapshots,search}.rs（cargo：盘扫起号∩地板、in-flight 双闸、undo
// 入口锁、api_rel＋refuse_link_escape 双闸、junction/混写被手改包），本册只钉前端半边：
//  · G7：文件/文件夹/部件名四口 V_SB_NAME——行为案（右键「保存为部件」：坏名 toast
//    点名 ⛔ 进 store；好名照落）＋源码钉（行内铅笔两口＋saveGate 口——四口同尺）。
//  · G8：renameFolder 回 boolean——行为案（撞名 false／no-op true ⛔ 撞名误报／真改
//    true＋文件随迁）＋handleFolderRenameCommit 按回值 toast（源码钉）。
//  · i18n：新键「重命名文件夹失败：已有同名文件夹」在册。
// ============================================================================
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildCellMenuItems } from '../../src/lib/sandboxCellMenu';
import { sandboxStore } from '../../src/store/sandboxStore';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
/** 源码钉防注释逃逸：先剥行注释再钉（R520 教训——调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');

/** node 环境没有 localStorage：装一颗内存实现，按 store 直读直写语义喂它（gateSystemSavePart 同款） */
function memLS(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => { m.clear(); },
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, v); },
  } as Storage;
}

describe('G7：右键「保存为部件」名字过 V_SB_NAME（行为案）', () => {
  const makeCtx = () => {
    const toasts: string[] = [];
    const saved: string[] = [];
    const noop = () => { /* 桩 */ };
    const ctx = {
      cell: { get: (k: string) => (k === 'celltype' ? 'sub1' : undefined) },
      cellId: 'c1', type: 'Subcircuit', multi: false, selCount: 1, paper: null,
      scopeToClicked: noop, deleteSelection: noop, copySelection: noop, duplicateSelection: noop,
      rotateSelection: noop, flipSelection: noop, alignSelection: noop, distributeSelection: noop,
      bringToFront: noop, selectAll: noop, setProp: noop, reconfigureCell: noop,
      resetIoOutput: noop, showToast: (m: string) => toasts.push(m), ensureSimRunning: noop,
      commit: noop, openDffPorts: noop, openFsm: noop, openBusDlg: noop, openMemView: noop,
      openMemPorts: noop, openInner: noop, openRebind: noop, startNoteEdit: noop,
      saveSubAsPart: (_cell: unknown, name: string) => { saved.push(name); },
    } as never as Parameters<typeof buildCellMenuItems>[0];
    return { ctx, toasts, saved };
  };
  const savePartItem = (ctx: Parameters<typeof buildCellMenuItems>[0]) =>
    buildCellMenuItems(ctx).find((i) => i.id === 'save-part-name');

  it('坏名（a:b）：toast 点名非法字符，⛔ 进部件名', () => {
    const { ctx, toasts, saved } = makeCtx();
    expect(savePartItem(ctx)?.input, '保存为部件菜单臂在场').toBeTruthy();
    savePartItem(ctx)!.input!.onCommit('a:b');
    expect(toasts.join('\n'), '坏名要说坏名的话').toContain('名称不能包含');
    expect(saved, '⛔ 坏名进 saveSubAsPart（a:b 落进 store 与部件名——G7 的病）').toHaveLength(0);
  });

  it('带路径段（sub/x）：同尺照拒（部件名单段）', () => {
    const { ctx, toasts, saved } = makeCtx();
    savePartItem(ctx)!.input!.onCommit('sub/x');
    expect(toasts.join('\n')).toContain('名称不能包含');
    expect(saved).toHaveLength(0);
  });

  it('好名照落（对照：合法名不受扰）', () => {
    const { ctx, toasts, saved } = makeCtx();
    savePartItem(ctx)!.input!.onCommit('half_adder');
    expect(saved, '合法部件名照进 saveSubAsPart').toEqual(['half_adder']);
    expect(toasts.join('\n')).not.toContain('名称不能包含');
  });

  it('空名（既有行为对照）', () => {
    const { ctx, toasts, saved } = makeCtx();
    savePartItem(ctx)!.input!.onCommit('   ');
    expect(toasts.join('\n')).toContain('请输入部件名称');
    expect(saved).toHaveLength(0);
  });
});

describe('G8：renameFolder 回 boolean（行为案）', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memLS()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('撞名＝false：树上一颗不动', () => {
    sandboxStore.createFolder('a/b');
    sandboxStore.createFolder('a/c');
    const f = sandboxStore.create('a/b/x');
    expect(sandboxStore.renameFolder('a/b', 'c'), '撞名＝真失败（调用方按回值报）').toBe(false);
    expect(sandboxStore.getFolders(), 'a/b 原样在').toContain('a/b');
    expect(sandboxStore.get(f.id)!.name, '文件没被搬走').toBe('a/b/x.djs');
  });

  it('no-op（「a/b」改成自己的叶子「b」）＝true——⛔ 先撞名后判等＝「改成自己的名字」被误报撞名', () => {
    sandboxStore.createFolder('a/b');
    const f = sandboxStore.create('a/b/x');
    expect(sandboxStore.renameFolder('a/b', 'b'), 'no-op＝达成（「没动」≠「失败」）').toBe(true);
    expect(sandboxStore.get(f.id)!.name).toBe('a/b/x.djs');
  });

  it('真改＝true：文件夹与其中文件同步随迁', () => {
    sandboxStore.createFolder('a/b');
    const f = sandboxStore.create('a/b/x');
    expect(sandboxStore.renameFolder('a/b', 'c')).toBe(true);
    expect(sandboxStore.get(f.id)!.name, '文件随文件夹改路径').toBe('a/c/x.djs');
    expect(sandboxStore.getFolders()).toContain('a/c');
    expect(sandboxStore.getFolders()).not.toContain('a/b');
  });
});

describe('G7：行内铅笔两口＋saveGate 口（源码钉）', () => {
  it('handleFileRenameCommit／handleFolderRenameCommit 顶部 V_SB_NAME；handleSaveGate 同尺', () => {
    const src = noLineComments(read('../../src/components/SandboxCanvas.tsx'));
    // 两口铅笔（文件 commit／文件夹 commit）各一道 V_SB_NAME——注释剥掉后数得出两道。
    expect((src.match(/const verr = V_SB_NAME\(name\);/g) || []).length,
      '行内铅笔恰两道 V_SB_NAME（文件＋文件夹 commit）').toBe(2);
    expect(src.match(/if \(verr\) \{ showToast\(verr\); return; \}/g)?.length,
      '坏名 toast 后收口（⛔ 带病名继续走 store）').toBe(2);
    // saveGate 口（「另存为部件」的行内落地臂）：同一把尺，错误进 setGateError。
    expect(src, 'saveGate 的名字同尺').toMatch(/const sverr = V_SB_NAME\(name\);/);
    expect(src, 'saveGate 坏名进 gateError 收口').toMatch(/if \(sverr\) \{ setGateError\(sverr\); return; \}/);
    // R521 G5 的 leaf 剥离仍在（纵深防御——G7 闸在前，剥路径段照旧）。
    expect(src).toMatch(/const leaf = name\.split\('\/'\)\.pop\(\) \|\| name;/);
  });
});

describe('G8：handleFolderRenameCommit 按回值 toast（源码钉）＋i18n 键在册', () => {
  it('renameFolder 回 false ⇒ toast 点名；新键 en.ts 在册', () => {
    const src = noLineComments(read('../../src/components/SandboxCanvas.tsx'));
    expect(src, '回值判空（void 静默假成功的反面——G8 主病）')
      .toMatch(/if \(!sandboxStore\.renameFolder\(tgt\.key, name\)\) \{/);
    const en = read('../../src/i18n/en.ts');
    expect(en, '撞名 toast 的键在 en.ts（⛔ 裸中文过海）')
      .toMatch(/'重命名文件夹失败：已有同名文件夹': 'Rename folder failed: a folder with that name already exists',/);
  });
});
