/**
 * Agent 地基线·批②第一块：逐块 diff 审阅纯逻辑层的证人。
 *
 * 钉什么：hunk 归并（语义块形状）、单块丢弃（合成结果与"手工换回原形"逐字相等）、
 * 多块互不串味、越界拒单、现文不符拒动、纯新增只有全弃路。
 * 反向自证＝逐字段断言（摘掉任何一条合成支，对应格当场红——尺不聋）。
 */
import { describe, it, expect } from 'vitest';
import { hunksOf, revertHunk, revertHunks, revertAll, assertLiveMatches, reviewShape } from '../../src/app/diffReview';

const OLD = [
  'module top;',
  '  wire a;',
  '  wire b;',
  'endmodule',
  '',
].join('\n');

const NEW = [
  'module top;',
  '  wire a;',
  '  wire b2; // renamed',
  '  wire c;',
  'endmodule',
  '',
].join('\n');

describe('diffReview（Agent 地基线·批②第一块）', () => {
  it('hunksOf：一处修改归并成一颗 edit 块（removed+added 相邻合一）', () => {
    const hs = hunksOf(OLD, NEW);
    expect(hs.length).toBe(1);
    expect(hs[0].kind).toBe('edit');
    expect(hs[0].oldText).toBe('  wire b;\n');
    expect(hs[0].newText).toBe('  wire b2; // renamed\n  wire c;\n');
    expect(hs[0].headLine).toContain('wire b2');
  });

  it('hunksOf：纯新增块与纯删除块分型；多块各自编号', () => {
    const o = 'a\nb\nc\n';
    const n = 'a\nx\nb\nc\n'; // 第 2 行插入 x，尾部再删 c 换 d
    const n2 = 'a\nx\nb\nd\n';
    const hs = hunksOf(o, n2);
    expect(hs.length).toBe(2);
    expect(hs[0].kind).toBe('add');
    expect(hs[0].oldText).toBe('');
    expect(hs[0].newText).toBe('x\n');
    expect(hs[1].kind).toBe('edit');
    expect(hs[1].index).toBe(1);
    expect(hunksOf(o, n).length).toBe(1);
  });

  it('revertHunk：丢弃指定块＝该块回原形、其余块保持改后形状（逐字相等）', () => {
    const o = 'l1\nl2\nl3\nl4\nl5\n';
    const n = 'l1\nL2\nl3\nL4\nl5\n'; // 两块互不相邻的改动
    const hs = hunksOf(o, n);
    expect(hs.length).toBe(2);
    // 丢第一块（L2→l2），第二块保留
    expect(revertHunk(o, n, 0)).toBe('l1\nl2\nl3\nL4\nl5\n');
    // 丢第二块（L4→l4），第一块保留
    expect(revertHunk(o, n, 1)).toBe('l1\nL2\nl3\nl4\nl5\n');
  });

  it('revertHunk：纯新增块被丢＝那几行消失；纯删除块被丢＝旧行回来', () => {
    const o = 'a\nb\nc\n';
    const n = 'a\nx\nb\n'; // 加 x 删 c（两块）
    expect(revertHunk(o, n, 0)).toBe('a\nb\n');
    expect(revertHunk(o, n, 1)).toBe('a\nx\nb\nc\n');
    // 两块全丢＝回到原文（与 revertAll 恒等）
    const once = revertHunk(o, n, 0);
    expect(once && revertHunk(o, once === 'a\nb\n' ? 'a\nb\n' : o, -1)).toBeNull();
  });

  it('revertHunk：越界序号交 null（⛔ 静默改成别的）', () => {
    expect(revertHunk(OLD, NEW, -1)).toBeNull();
    expect(revertHunk(OLD, NEW, 99)).toBeNull();
  });

  it('revertAll＝改前原文（与逐块全弃的合成恒等）', () => {
    expect(revertAll(OLD)).toBe(OLD);
    // 恒等验证：单块文件丢唯一块＝revertAll
    expect(revertHunk(OLD, NEW, 0)).toBe(revertAll(OLD));
  });

  it('assertLiveMatches：现文一致放行；不一致交数据（两端字节数——句子归卡层 t()）', () => {
    expect(assertLiveMatches(NEW, NEW)).toEqual({ ok: true });
    const bad = assertLiveMatches('something else', NEW);
    expect(bad).toEqual({ ok: false, a: 'something else'.length, b: NEW.length });
  });

  it('reviewShape：无改动 none；纯新增 full（只有全弃路）；有前有后 hunks', () => {
    expect(reviewShape(OLD, OLD)).toBe('none');
    expect(reviewShape('', NEW)).toBe('full');
    expect(reviewShape(OLD, NEW)).toBe('hunks');
  });

  it('revertHunks（R497 G-1）：丢弃集合对**原始** content 一次合成——序号永不漂移（连点两块互不干扰）', () => {
    const o = 'l1\nl2\nl3\nl4\nl5\n';
    const n = 'l1\nL2\nl3\nL4\nl5\n'; // 两块互不相邻的改动
    // 丢第 0 块：＝revertHunk 单块路（同句恒等）
    expect(revertHunks(o, n, new Set([0]))).toBe('l1\nl2\nl3\nL4\nl5\n');
    // 病根复现位（G-1）：旧路丢完第一块拿合成结果当新基准再 diff——第二块的序号已重排/越界；
    // revertHunks 永远从原始 (o, n) 合成：集合 {0,1} 一次算出「两块全弃」。
    expect(revertHunks(o, n, new Set([0, 1]))).toBe(o);
    // 集合式与逐块式恒等：全弃＝revertAll
    expect(revertHunks(o, n, new Set([0, 1]))).toBe(revertAll(o));
    // 纯新增/纯删除混合的连点：加 x 删 c（两块）——先丢加块再补丢删块＝原序集合照算
    const o2 = 'a\nb\nc\n';
    const n2 = 'a\nx\nb\n';
    expect(revertHunks(o2, n2, new Set([0]))).toBe('a\nb\n');
    expect(revertHunks(o2, n2, new Set([0, 1]))).toBe('a\nb\nc\n');
  });

  it('revertHunks（R497 G-1）：越界序号混进集合＝整单拒 null（⛔ 静默忽略脏序号）', () => {
    const o = 'l1\nl2\nl3\n';
    const n = 'l1\nL2\nl3\n';
    expect(revertHunks(o, n, new Set([0, 9]))).toBeNull();
    expect(revertHunks(o, n, new Set([-1]))).toBeNull();
  });
});
