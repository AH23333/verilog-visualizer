/**
 * 长任务面②：停一轮的两条路（按有没有取消通道分档，⛔ 混着说）。
 *  ① 编译链（useHostCompile.cancelCompile：seqRef 拨代＋compiling 复位＋**逐臂说实话**——
 *    worker 化后有真取消通道：killed ⇒「已取消／worker 已终止」；没有 worker 的主线程兜底路
 *    ⇒ 退回放弃等待「综合若在跑，跑完结果不落盘不上屏」；
 *    CanvasApp 钮接线〔compiling 时才显示＋stopPropagation 防 details 折叠抢点击〕）；
 *  ② 搜索链（SearchView.abandon：seq 拨代＋busy 复位——旧 receipt 照留〔前一轮结果不清〕；
 *    这一面**仍无**取消通道＝只许说放弃等待，⛔ 说成「已停止」）；
 *  ③ 批量替换链**裁决在案**：⛔ 加放弃钮（写盘半途「已取消」比不能停更坏——undo 栈是既有后悔药）；
 *  ④ i18n 键在册（⛔ 中文原文漏译）＋撤下的两颗编译放弃钮文案⛔ 长回来（真取消钮已上架）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const readFile = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('① 编译放弃链（useHostCompile.cancelCompile）', () => {
  const hook = readFile('src/canvas/useHostCompile.ts');
  it('seqRef 拨代（世代闸丢弃旧结果——compile 里每拍 mySeq 对账的那几颗）', () => {
    expect(hook).toContain('seqRef.current += 1;');
    expect(hook, '世代闸在案（放弃后旧结果回来即丢 ⛔ 上屏）').toContain('if (mySeq !== seqRef.current) return;');
  });
  it('compiling 复位＋逐臂诚实注（killed 那一维由 cancelCurrentCompile 的返回值答）', () => {
    expect(hook).toContain('setCompiling(false);');
    expect(hook, '真取消那一枪在场（⛔ 只拨世代闸装停）').toContain('const killed = cancelCurrentCompile();');
    expect(hook, 'killed 决定说哪一句（⛔ 两句混成一句）').toContain('(killed\n');
    expect(hook).toContain('已取消编译——综合已立即停止（worker 已终止，没有半份产物）。');
    expect(hook, '没有 worker 的兜底路仍说实话（⛔ 装「已停止」）').toContain('已放弃这轮编译——综合若在跑，跑完结果不落盘不上屏。');
  });
  it('CanvasApp 钮接线（compiling 时才显示＋stopPropagation＋锚点）', () => {
    const app = readFile('src/canvas/CanvasApp.tsx');
    expect(app).toContain('data-workbench-compile-abandon');
    expect(app, 'compiling 条件渲染（⛔ 编译完还摆着）').toContain('{compiling && (');
    expect(app, 'stopPropagation（⛔ details 折叠抢点击）').toContain('e.stopPropagation(); cancelCompile();');
    expect(app, 'cancelCompile 从 hook 解构').toContain('cancelCompile } = useHostCompile()');
  });
});

describe('② 搜索放弃链（SearchView.abandon）', () => {
  const view = readFile('src/app/SearchView.tsx');
  it('abandon 臂：seq 拨代＋busy 复位（⛔ 清旧 receipt——前一轮结果照留）', () => {
    expect(view).toContain('const abandon = () => { seq.current++; onPatch({ busy: false, error: null }); };');
  });
  it('钮接线（busy 时才显示＋锚点＋诚实 title〔宿主那枪照跑〕）', () => {
    expect(view).toContain('data-workbench-search-abandon');
    expect(view).toContain("{session.busy && (");
    expect(view).toContain('宿主那枪跑完后结果丢弃，不上屏');
  });
});

describe('③ 批量替换链裁决（⛔ 假取消）', () => {
  it('替换区⛔ 放弃钮（写盘半途「已取消」比不能停更坏——undo 栈是既有后悔药）', () => {
    const view = readFile('src/app/SearchView.tsx');
    const replaceSection = view.slice(view.indexOf('data-workbench-replace-preview'));
    expect(replaceSection, '替换区⛔ 放弃钮').not.toContain('data-workbench-search-abandon');
    expect(view, 'undo 栈在案（替换的后悔药——⛔ 假取消）').toContain('pushReplaceUndo');
  });
});

describe('④ i18n 键在册', () => {
  it('en.ts 七键全（放弃三颗＋兜底注一颗＋真取消三颗；⛔ 英文界面漏中文原文）', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ["'放弃':", "'放弃搜索':", "'放弃这次搜索（宿主那枪跑完后结果丢弃，不上屏）':", "'已放弃这轮编译——综合若在跑，跑完结果不落盘不上屏。':", "'取消编译':", "'取消编译（立即停止，没有半份产物）':", "'已取消编译——综合已立即停止（worker 已终止，没有半份产物）。':"]) {
      expect(en.includes(k), `en.ts 键在册：${k}`).toBe(true);
    }
  });
  it('编译放弃钮那两颗旧文案⛔ 长回来（真取消钮已上架＝表里留着就是孤儿键）', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en, '旧钮名已撤（现名＝取消编译）').not.toContain("'放弃编译':");
    expect(en, '旧钮 title 已撤（现 title＝立即停止，没有半份产物）').not.toContain("'放弃这轮编译（综合若在跑，跑完结果不落盘）':");
  });
});
