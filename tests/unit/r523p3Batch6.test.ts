// @vitest-environment node
// ============================================================================
// R523（22 号档·P3 批 6「七颗杂病批」）前端判据——G9/G10/G12/G13 四颗行为案，
// G14/G15/G16 三颗源码钉（组件无 jsdom 环境，行为面由锚点钉住），i18n 新键在册。
//  · G9：fillMem 帽 256→4096（abits=10 → 1024 字全动；abits>12 防御帽＋toast 诚实折头）；
//    MemoryViewModal.fillAll 同尺（展示帽 256 之外的字一并填）。
//  · G10：overlayAnnotations 还 noteFontScale/noteUserSized（第三条还原路补角）。
//  · G12：执行结果句点名失败的档（帽 3 个＋…）。
//  · G13：新窗臂 await＋catch 折 openError；诚实回退臂 spawn 失败 ⛔ 谎称「已在新窗口打开」。
//  · G14：三张错误脸纵排容器（同位 fixed 互遮的反面）。
//  · G15：CanvasApp 手搓 notice 计时器拆净（迁 useTransientNote＋noticeService）。
//  · G16：dragDepth 计数拆净（dragover 置位＋dragend/drop 清位＋folder 让位）。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildCellMenuItems } from '../../src/lib/sandboxCellMenu';
import { overlayAnnotations } from '../../src/lib/annotationCell';
import { collectHitsInText, openRenameReview, executeCheckedRename, getRenameReview } from '../../src/app/renameCrossFile';
import { openProjectWindow, registerRootSwapHooks } from '../../src/app/openWindowDecision';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
/** 源码钉防注释逃逸：先剥行注释再钉（R520 教训——调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');

/* ── 共用 mock 台：host/desktop（G12 的读写桥＋G13 的 spawn 枪）＋windowOpenModeReader ── */
const h = vi.hoisted(() => ({
  folder: 'on' as 'on' | 'off' | 'prompt',
  spawn: async (..._a: unknown[]) => undefined as unknown,
  read: new Map<string, string>(),
  writeFail: new Set<string>(),
  wrote: new Map<string, string>(),
}));
vi.mock('../../src/lib/host/desktop', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/lib/host/desktop')>();
  return {
    ...orig,
    desktopInvoke: vi.fn((...args: unknown[]) => h.spawn(...args)),
    bridgeReadSource: vi.fn(async (p: string) => ({ content: h.read.get(p) ?? '' })),
    bridgeWriteTextFile: vi.fn(async (p: string, text: string) => {
      if (h.writeFail.has(p)) throw new Error('EACCES');
      h.wrote.set(p, text);
    }),
  };
});
vi.mock('../../src/app/windowOpenModeReader', () => ({
  loadWindowOpenModes: vi.fn(async () => ({ folder: h.folder, file: 'on' as const })),
}));

/* ── G9：fake 记忆（Vector3vl 的形状：fromBin/zeros 静态＋构造器从实例取）── */
class FakeVec {
  constructor(public s: string) { /* 桩 */ }
  static fromBin(s: string): FakeVec { return new FakeVec(s); }
  static zeros(n: number): FakeVec { return new FakeVec('0'.repeat(n)); }
}

describe('G9：fillMem 帽 256→4096（行为案——「全部」是真全部）', () => {
  const makeCtx = (abits: number, bits = 4) => {
    const toasts: string[] = [];
    const triggers: string[] = [];
    const setCalls: number[] = [];
    const mem = {
      get: (_a: number) => new FakeVec('x'),
      set: (a: number, _v: FakeVec) => { setCalls.push(a); },
    };
    const cell = {
      get: (k: string) => (k === 'bits' ? bits : k === 'abits' ? abits : undefined),
      memdata: mem,
      trigger: (ev: string) => { triggers.push(ev); },
    };
    const noop = () => { /* 桩 */ };
    const ctx = {
      cell, cellId: 'c1', type: 'Memory', multi: false, selCount: 1, paper: null,
      scopeToClicked: noop, deleteSelection: noop, copySelection: noop, duplicateSelection: noop,
      rotateSelection: noop, flipSelection: noop, alignSelection: noop, distributeSelection: noop,
      bringToFront: noop, selectAll: noop, setProp: noop, reconfigureCell: noop,
      resetIoOutput: noop, showToast: (m: string) => toasts.push(m), ensureSimRunning: noop,
      commit: noop, openDffPorts: noop, openFsm: noop, openBusDlg: noop, openMemView: noop,
      openMemPorts: noop, openInner: noop, openRebind: noop, startNoteEdit: noop,
      saveSubAsPart: noop,
    } as never as Parameters<typeof buildCellMenuItems>[0];
    return { ctx, toasts, triggers, setCalls };
  };
  const fillItem = (ctx: Parameters<typeof buildCellMenuItems>[0], label: string) =>
    buildCellMenuItems(ctx).find((i) => i.label === label);

  it('abits=10：清零动满 1024 字（旧帽 256 只动 1/4 还谎报全量——本批的病）', () => {
    const { ctx, toasts, triggers, setCalls } = makeCtx(10);
    fillItem(ctx, '内存清零')!.action!();
    expect(setCalls.length, '1024 字全动（1<<10）').toBe(1024);
    expect(Math.max(...setCalls), '末地址 1023（前 256 之外的字也动）').toBe(1023);
    expect(triggers).toContain('manualMemChange');
    expect(toasts.join('\n'), '合档帽内 toast 不带折头（「全部」为真）').toContain('内存已清零');
    expect(toasts.join('\n')).not.toContain('仅前 4096 字');
  });

  it('abits=12 上沿：全置 1 动满 4096 字', () => {
    const { ctx, toasts, setCalls } = makeCtx(12);
    fillItem(ctx, '内存全部置 1')!.action!();
    expect(setCalls.length).toBe(4096);
    expect(toasts.join('\n')).toContain('内存已全部置 1');
    expect(toasts.join('\n')).not.toContain('仅前 4096 字');
  });

  it('abits=14（手改 .djs 的荒谬位宽）：防御帽 4096＋toast 诚实折头', () => {
    const { ctx, toasts, setCalls } = makeCtx(14);
    fillItem(ctx, '内存清零')!.action!();
    expect(setCalls.length, '防御帽 4096（输入面帽 1–12 之外的兜底）').toBe(4096);
    expect(toasts.join('\n'), '帽不住了要说帽不住的话').toContain('仅前 4096 字');
  });

  it('abits=3（对照：小记忆全量清零照旧）', () => {
    const { ctx, setCalls } = makeCtx(3);
    fillItem(ctx, '内存清零')!.action!();
    expect(setCalls.length).toBe(8);
  });

  it('MemoryViewModal.fillAll 同尺（源码钉）：展示帽之外的字一并填', () => {
    const src = noLineComments(read('../../src/components/MemoryViewModal.tsx'));
    expect(src, 'fillAll 按整片内存（防御帽 12 位）填').toMatch(/const total = 1 << Math\.min\(Math\.max\(abits, 1\), 12\);/);
    expect(src, '旧病形（只填展示帽 words＝前 256 字）⛔ 复辟').not.toMatch(/a < words; a\+\+\) mem\.set\(a, vec\)/);
  });

  it('旧帽形 ⛔ 复辟（sandboxCellMenu 源码钉）＋en 新键在册', () => {
    const src = noLineComments(read('../../src/lib/sandboxCellMenu.ts'));
    expect(src, '4096 帽在场').toMatch(/1 << Math\.min\(Math\.max\(abitsN, 1\), 12\)/);
    expect(src, '旧 256 帽复辟＝「全部」又变谎话').not.toMatch(/Math\.min\(1 << [^,]+, 256\)/);
    const en = read('../../src/i18n/en.ts');
    expect(en).toContain("'内存已置 1（地址位宽超常，仅前 4096 字）':");
    expect(en).toContain("'内存已清零（地址位宽超常，仅前 4096 字）':");
  });
});

describe('G10：overlayAnnotations 还 noteFontScale/noteUserSized（行为案——第三条还原路）', () => {
  class FakeAnn {
    sets: Array<[string, unknown]> = [];
    constructor(public init: unknown) { /* 桩 */ }
    set(k: string, v: unknown) { this.sets.push([k, v]); return this; }
    prop(_k: string, _v: unknown) { return this; }
    get(_k: string) { return undefined; }
  }

  it('存档带缩放对 ⇒ 叠加出来的便签还上（字号不再按 1 画）', () => {
    const added: FakeAnn[] = [];
    const paper = { model: { addCell: (c: FakeAnn) => { added.push(c); } } };
    const djs = { cells: { Annotation: FakeAnn } };
    const n = overlayAnnotations(paper as never, djs, [
      {
        type: 'Annotation', id: 'n1', label: 'hi', position: { x: 3, y: 4 },
        size: { width: 355, height: 150 }, angle: 30,
        noteFontScale: 1.968, noteUserSized: true,
      },
    ]);
    expect(n).toBe(1);
    expect(added).toHaveLength(1);
    const sets = added[0].sets.map(([k]) => k);
    expect(sets, 'noteUserSized 还上（sandboxLoad :167 同形）').toContain('noteUserSized');
    expect(added[0].sets.some(([k, v]) => k === 'noteFontScale' && v === 1.968),
      'noteFontScale 还上（sandboxLoad :168 同形——丢了它重开拉伸就白做）').toBe(true);
  });

  it('存档没带缩放对 ⇒ 不硬塞（对照）', () => {
    const added: FakeAnn[] = [];
    const paper = { model: { addCell: (c: FakeAnn) => { added.push(c); } } };
    const djs = { cells: { Annotation: FakeAnn } };
    overlayAnnotations(paper as never, djs, [
      { type: 'Annotation', label: 'plain', position: { x: 0, y: 0 } },
    ]);
    const sets = added[0].sets.map(([k]) => k);
    expect(sets).not.toContain('noteFontScale');
    expect(sets).not.toContain('noteUserSized');
  });

  it('另两条还原路仍带这对（源码钉——三路同尺）', () => {
    const ser = noLineComments(read('../../src/lib/sandboxSerialize.ts'));
    const load = noLineComments(read('../../src/lib/sandboxLoad.ts'));
    expect(ser).toMatch(/cell\.noteFontScale = Number\(c\.get\('noteFontScale'\)\)/);
    // R542（F9 吞错收口）重钉：裸 set 旧形改 setTracked（语义不变——失败从静默改记账）。
    expect(load).toMatch(/setTracked\(cell, 'noteFontScale', Number\(c\.noteFontScale\), c\)/);
  });
});

describe('G12：执行结果句点名失败的档（行为案——帽 3 个＋…）', () => {
  beforeEach(() => {
    h.read.clear(); h.writeFail.clear(); h.wrote.clear();
  });

  const openSession = (files: string[]) => {
    const hits = files.flatMap((p) => collectHitsInText(p, `module foo;\nendmodule\n`, 'foo', true));
    openRenameReview({ word: 'foo', newName: 'bar', currentApplied: 0, hits, unreadable: 0 });
  };

  it('两颗失败：点名 a.v、b.v（旧句只有计数——用户逐颗开文件对照才知道）', async () => {
    for (const p of ['a.v', 'b.v', 'c.v']) h.read.set(p, 'module foo;\nendmodule\n');
    h.writeFail.add('a.v'); h.writeFail.add('b.v');
    openSession(['a.v', 'b.v', 'c.v']);
    await executeCheckedRename();
    const st = getRenameReview();
    expect(st.phase).toBe('done');
    expect(st.result, '计数＋点名同句').toContain('2 个文件写失败：a.v、b.v');
    expect(st.result).not.toContain('…');
    expect(h.wrote.has('c.v'), '成功那颗照写').toBe(true);
  });

  it('四颗失败：帽 3 个点名＋…（externalDrop/ExplorerOps 的 slice(0,3) 同形）', async () => {
    for (const p of ['a.v', 'b.v', 'c.v', 'd.v', 'e.v']) h.read.set(p, 'module foo;\nendmodule\n');
    for (const p of ['a.v', 'b.v', 'c.v', 'd.v']) h.writeFail.add(p);
    openSession(['a.v', 'b.v', 'c.v', 'd.v', 'e.v']);
    await executeCheckedRename();
    const st = getRenameReview();
    expect(st.result).toContain('4 个文件写失败：a.v、b.v、c.v…');
    expect(st.result, '第 4 颗档名不点名（帽 3）').not.toContain('d.v');
  });

  it('零失败：结果句不带失败段（对照——点名的反面不是常驻后缀）', async () => {
    h.read.set('a.v', 'module foo;\nendmodule\n');
    openSession(['a.v']);
    await executeCheckedRename();
    expect(getRenameReview().result).not.toContain('写失败');
  });
});

describe('G13：新窗臂 await＋catch 折 openError（行为案——回执半环闭合）', () => {
  beforeEach(() => {
    registerRootSwapHooks(null);   // 壳挂钩不在＝诚实回退臂（决策臂的另一半）
    h.folder = 'on';
    h.spawn = async () => undefined;
  });

  it('新窗臂 spawn 成功：回执干净（canceled=false、无 openError）', async () => {
    const out = await openProjectWindow('/tmp/p');
    expect(out.canceled).toBe(false);
    expect(out.openError).toBeUndefined();
  });

  it('新窗臂 spawn 拒单：openError 点名（旧形 fire-and-forget＝点了没反应＋unhandled rejection）', async () => {
    h.spawn = async () => { throw new Error('[API_IO] spawn boom'); };
    const out = await openProjectWindow('/tmp/p');
    expect(out.canceled).toBe(false);
    expect(out.openError, '宿主那句带码原话折进回执').toContain('spawn boom');
  });

  it('诚实回退臂 spawn 拒单：⛔ 谎称「已在新窗口打开」（honest 让位给 openError）', async () => {
    h.folder = 'off';   // → currentWindow → swapHooks 不在 → honestFallback
    h.spawn = async () => { throw new Error('[API_IO] spawn boom'); };
    const out = await openProjectWindow('/tmp/q');
    expect(out.openError).toContain('spawn boom');
    expect(out.honest, '枪没响还报「已在新窗口打开」＝G13 同族的谎').toBeUndefined();
  });

  it('诚实回退臂 spawn 成功：honest 照旧（对照——回退那句话不丢）', async () => {
    h.folder = 'off';
    const out = await openProjectWindow('/tmp/q');
    expect(out.honest).toContain('已在新窗口打开');
    expect(out.openError).toBeUndefined();
  });

  it('五口 catch 臂＋spawnNewWindow 双点（源码钉）＋en 新键在册', () => {
    const dec = noLineComments(read('../../src/app/openWindowDecision.ts'));
    expect(dec, '新窗那一枪收进带 catch 的单主人').toMatch(/async function spawnNewWindow\(root: string \| undefined, out: OpenProjectOutcome\)/);
    expect(dec, '拒单折回执').toMatch(/out\.openError = errorText\(e, 200\);/);
    expect((dec.match(/await spawnNewWindow\(root, out\);/g) ?? []).length,
      '主臂＋诚实回退臂两处都走它（⛔ 一处 await 一处 fire-and-forget 的半环）').toBe(2);
    const home = noLineComments(read('../../src/app/Home.tsx'));
    // R667sd：三口的 catch 已收进唯一开窗臂 openProject 的 try/catch（reportOpenFailure），
    // JSX 不再各挂 .then().catch()。钉两件事：三口都只调 openProject；臂内仍有 catch 兜底。
    expect((home.match(/void openProject\(/g) ?? []).length,
      'Home 三口都走唯一开窗臂（打开文件夹/重开当前根/最近工程行）').toBe(3);
    expect(home, '臂内有 catch 兜底（⛔ 回执半环）').toContain('catch (e) { reportOpenFailure(e); }');
    // R589 ③：Home 那句 `bits.join('；')` 搬进共用 `openOutcomeText`（C 面＝换根失败卡片要分段），
    // 字面 `r.openError` 随之从 Home.tsx 消失。⛔ 摘判定：语义改由「共用算式仍吃 openError」钉住，
    // 并补一条反向钉＝⛔ Home 再各写一遍拼接（搬家只为消重复，不是为了丢语义）。
    expect(home, 'Home 三口都走共用回执算式').toContain('openOutcomeText(r)');
    expect(dec, 'openError 不许从共用算式里蒸发').toMatch(/r\.openError/);
    expect(home, '⛔ 退回 Home 自己拼 bits.join').not.toMatch(/bits\.join/);
    const ide = noLineComments(read('../../src/app/IdeShell.tsx'));
    expect((ide.match(/\.then\(reportOpenWindow\)\.catch\(reportOpenFailure\)/g) ?? []).length,
      'IdeShell 命令两口各带 catch（openProject/reopenProject）').toBe(2);
    expect(ide).toContain('r.openError');
    const en = read('../../src/i18n/en.ts');
    expect(en).toContain("'打开工程没成：{msg}':");
  });
});

describe('G14：三张错误脸纵排容器（源码钉——同位 fixed 互遮的反面）', () => {
  it('一张容器 owns 几何；各脸锚与收条原样', () => {
    const src = noLineComments(read('../../src/doc/DocApp.tsx'));
    expect(src, '纵排容器在场').toContain('data-doc-error-stack');
    expect(src, '容器纵向排（flexDirection: column）').toMatch(/flexDirection: 'column'/);
    // R593／#31 换代（R466⑪ 同先例：判据一字未动＝**fixed top:8 那道几何仍只此一处（容器）**，
    // 字面随形走——容器那颗偏移法居中 `left:'50%'`+`translateX(-50%)` 会把 shrink-to-fit 的可用宽
    // 吃成半条父宽（窄窗里三张错误脸一字一行），改成 `left:0/right:0`+`width:'fit-content'`+`margin:'0 auto'`）。
    expect((src.match(/position: 'fixed', top: 8, left: 0, right: 0, width: 'fit-content', margin: '0 auto'/g) ?? []).length,
      'fixed top:8 几何只此一处（容器）——三脸各自 fixed 互遮的旧形 ⛔ 复辟').toBe(1);
    expect((src.match(/position: 'fixed', top: 8, left: '50%'/g) ?? []).length,
      '旧偏移法居中回潮＝那一族的病根（可用宽只剩半条父宽）').toBe(0);
    expect((src.match(/zIndex: 92/g) ?? []).length, 'zIndex 只剩容器一颗').toBe(1);
    expect(src).not.toMatch(/zIndex: 9[01]\b/);
    for (const anchor of ['data-doc-save-error', 'data-doc-refused', 'data-doc-bindfail', 'data-doc-bindfail-dismiss', 'data-doc-bindsaved']) {
      expect(src, `稳定锚仍在（活闸按锚认脸）：${anchor}`).toContain(anchor);
    }
    expect(src, 'bindsaved 与红条的互斥照旧').toContain('bindNote && !bindFail');
  });
});

describe('G15：CanvasApp 手搓 notice 计时器拆净（源码钉——收编 useTransientNote＋noticeService）', () => {
  it('transient 臂走 hook；sticky/action 臂走 noticeService；手搓计时器复辟 ⛔', () => {
    const src = noLineComments(read('../../src/canvas/CanvasApp.tsx'));
    expect(src, '格内瞬时注行唯一实现接上').toContain('useTransientNote(6000)');
    expect(src, '手搓计时器复辟（useTransientNote 宣言外的第六颗）').not.toMatch(/noticeTimer/);
    expect(src, '手搓 notice state 复辟').not.toMatch(/setNotice\(/);
    expect(src, '导出成功 sticky 臂走壳级服务（SandboxCanvas 同款）').toMatch(/sticky: true,/);
    expect(src, '「打开所在目录」钮随服务栈（点击即关＝服务层自家的事）').toContain("'打开所在目录'");
    expect(src, '「未启动仿真」sticky 句柄化（running 恢复按句柄撤）').toMatch(/simStopNoteRef\.current\.dismiss\(\)/);
    expect(src, 'transient 臂渲染锚保留').toContain('data-canvas-notice');
    expect(src).toContain('noticeLine !== null');
  });
});

describe('G16：dragDepth 计数拆净（源码钉——dragover 置位＋dragend/drop 清位）', () => {
  it('根置位幂等；真离根才清；文件夹行根让位；drop/dragend 双清', () => {
    const src = noLineComments(read('../../src/components/SandboxFileTree.tsx'));
    expect(src, 'dragDepth 复辟（dragover 连发计数漂移的病根）').not.toMatch(/dragDepth/);
    expect(src, 'dragover 只置位（幂等）').toMatch(/setDragOverRoot\(true\);/);
    expect(src, 'dragover 计数 ++ 复辟').not.toMatch(/current\+\+/);
    expect(src, '真离根才清（target===currentTarget；子行间挪动的 dragleave 是冒泡噪声）')
      .toMatch(/if \(e\.target === e\.currentTarget\) \{ setDragOverRoot\(false\); setDragOverFolder\(null\); \}/);
    expect(src, '落点是文件夹＝根虚线让位（同屏双亮的反面）').toMatch(/\/\/ G16：落点是文件夹/);
    expect(src, 'drop 双清').toMatch(/onDrop=\{\(e\) => \{\s*e\.preventDefault\(\); setDragOverRoot\(false\); setDragOverFolder\(null\);/);
  });
});
