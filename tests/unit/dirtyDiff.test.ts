/**
 * UI 拉齐批 B68 闸：编辑器内对比视图（buffer ⇄ 磁盘版——⛔ 依赖 git）——
 *  ① LCS 行差（add/change/delete 三档＋区域压缩＋平手吃 add〔纯插入 ⛔ 折成 change〕＋行帽）；
 *  ② 装饰映射（delete 锚行夹界／add-change 逐行）；
 *  ③ 接线源码钉（挂载 effect 装饰链＋保存/重载臂＋差异钮与动作条＋只读藏写动作＋CSS/en）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { lineDiff, decorationsFromDiff, DIFF_LINE_CAP } from '../../src/app/dirtyDiff';

describe('B68 ①：LCS 行差', () => {
  it('全同＝空账；纯插入＝add（平手吃 add——⛔ 折成 change 假账）', () => {
    expect(lineDiff('a\nb\nc', 'a\nb\nc')).toEqual([]);
    expect(lineDiff('a\nb\nc', 'a\nx\nb\nc')).toEqual([
      { kind: 'add', newStart: 2, newCount: 1, oldStart: 2, oldCount: 0 },
    ]);
  });
  it('纯删除＝delete（锚定新文删除点行；文末删＝锚最后一行）', () => {
    expect(lineDiff('a\nb\nc\nd', 'a\nd')).toEqual([
      { kind: 'delete', newStart: 2, newCount: 0, oldStart: 2, oldCount: 2 },
    ]);
    expect(lineDiff('a\nb', 'a')).toEqual([
      { kind: 'delete', newStart: 2, newCount: 0, oldStart: 2, oldCount: 1 },
    ]);
  });
  it('改行＝change（del＋add 相邻折一颗——⛔ 一红一绿两笔）；多行改多行＝行数照实', () => {
    expect(lineDiff('a\nb\nc', 'a\nx\nc')).toEqual([
      { kind: 'change', newStart: 2, newCount: 1, oldStart: 2, oldCount: 1 },
    ]);
    expect(lineDiff('a\nb1\nb2\nc', 'a\nx1\nx2\nx3\nc')).toEqual([
      { kind: 'change', newStart: 2, newCount: 3, oldStart: 2, oldCount: 2 },
    ]);
  });
  it('混合现场＝区域各自成账且顺序照行号', () => {
    expect(lineDiff('a\nb\nc\nd\ne', 'x\na\nc\nd\ne\nf')).toEqual([
      { kind: 'add', newStart: 1, newCount: 1, oldStart: 1, oldCount: 0 },
      { kind: 'delete', newStart: 3, newCount: 0, oldStart: 2, oldCount: 1 },   // 删 'b'＝锚到新文跟随行 'c'（第 3 行）
      { kind: 'add', newStart: 6, newCount: 1, oldStart: 6, oldCount: 0 },       // 末行 'f'（第 6 行）＝纯尾插
    ]);
  });
  it('平手现场（交换两行）：吃 add——add 在前 delete 断后（⛔ 折成 change 假账）', () => {
    expect(lineDiff('a\nx', 'x\na')).toEqual([
      { kind: 'add', newStart: 1, newCount: 1, oldStart: 1, oldCount: 0 },
      { kind: 'delete', newStart: 3, newCount: 0, oldStart: 2, oldCount: 1 },
    ]);
  });
  it('行帽：超 DIFF_LINE_CAP＝空账（O(n·m) 诚意边界——档头说破⛔ 装全绿）', () => {
    const big = Array.from({ length: DIFF_LINE_CAP + 1 }, (_, i) => `l${i}`).join('\n');
    expect(lineDiff(big, 'x')).toEqual([]);
    expect(lineDiff('x', big)).toEqual([]);
  });
});

describe('B68 ②：装饰映射', () => {
  it('add/change 逐行铺开；delete 锚行一条（夹到新文行域内）', () => {
    expect(decorationsFromDiff([
      { kind: 'add', newStart: 2, newCount: 2, oldStart: 1, oldCount: 0 },
      { kind: 'change', newStart: 5, newCount: 1, oldStart: 4, oldCount: 1 },
      { kind: 'delete', newStart: 9, newCount: 0, oldStart: 8, oldCount: 3 },
    ], 10)).toEqual([
      { line: 2, kind: 'add' }, { line: 3, kind: 'add' },
      { line: 5, kind: 'change' },
      { line: 9, kind: 'delete' },
    ]);
  });
  it('文末删除锚＝夹到最后一行（新文没第 N+1 行可锚）', () => {
    expect(decorationsFromDiff([{ kind: 'delete', newStart: 2, newCount: 0, oldStart: 2, oldCount: 1 }], 1))
      .toEqual([{ line: 1, kind: 'delete' }]);
    expect(decorationsFromDiff([], 5)).toEqual([]);
  });
});

describe('B68 ③：接线源码钉', () => {
  it('挂载 effect 装饰链（算子走 dirtyDiff——⛔ 壳里第二份）＋干净整颗清空', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    expect(sh).toContain("import { lineDiff, decorationsFromDiff, DIFF_LINE_CAP } from './dirtyDiff';");
    // B79：超帽文件⛔ 读盘（帽判前置——readDisk 全文 IPC 空转的病根钉）
    expect(sh).toContain('if (m2.getLineCount() > DIFF_LINE_CAP) {');
    expect(sh).toContain('decorationsFromDiff(lineDiff(disk, m3.getValue()), m3.getLineCount())');
    expect(sh).toContain('linesDecorationsClassName: `vv-dd-gutter-${d.kind}`');
    expect(sh).toContain('dirtyDecoRef.current = edCreated.deltaDecorations(dirtyDecoRef.current, []);');
    expect(sh).toContain('setTimeout(refreshDirtyDeco, 300)');
  });
  it('保存/重载两臂尾调刷新＋外部变动拍（onFsTick）', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    const arms = sh.match(/dirtyDecoRefreshRef\.current\?\.\(\);/g) ?? [];
    expect(arms.length, '保存臂＋重载臂＋diff 回收三处调刷新').toBeGreaterThanOrEqual(3);
    expect(sh).toContain('fsOffDeco = onFsTick(');
  });
  it('差异钮（脏或开着才画）＋动作条两臂走既有主人＋只读藏写动作', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    expect(sh).toContain('{(isDirtyNow || diffOpen) && (');
    expect(sh).toContain('data-workbench-source-diff');
    expect(sh).toContain('data-workbench-diff-bar');
    expect(sh).toContain('onClick={revertFromDisk}');
    expect(sh).toContain('onClick={saveOverDisk}');
    expect(sh).toContain('void doReloadFromDisk(');   // 放弃改动＝既有重载主人（⛔ 第二条写链）
    expect(sh).toContain('void saveDirtyNow().then((ok) => { if (ok) void refreshDiffBase(); });');
    expect(sh).toContain('originalEditable: false,');
    expect(sh).toContain('monaco.editor.createDiffEditor(host2, {');
  });
  it('DiffEditor 生命（原 model 随基准建＋基准换＝就地刷值⛔ 重挂）＋CSS/en 锚', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    expect(sh).toContain('monaco.editor.createModel(base, liveModel.getLanguageId())');
    expect(sh).toContain('de.setModel({ original: orig, modified: liveModel });');
    expect(sh).toContain('diffOrigRef.current?.setValue(diffBase);');
    const css = readFile('src/app/ide.css');
    for (const sel of ['.vv-dd-gutter-add', '.vv-dd-gutter-change', '.vv-dd-gutter-delete', '.vv-dd-line-add', '.vv-diff-host', '.vv-diff-bar']) {
      expect(css.includes(sel), `样式锚在册：${sel}`).toBe(true);
    }
    const en = readFile('src/i18n/en.ts');
    for (const k of ['查看与磁盘差异', '返回编辑', '放弃改动恢复磁盘版', '保存覆盖磁盘', '刷新基准', '{name} 已放弃编辑器里的改动，恢复磁盘版。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
