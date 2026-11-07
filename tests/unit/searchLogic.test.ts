/**
 * 批次 C1：全局搜索纯逻辑单测（高亮范围钳位／分组计数／截断档位——searchLogic.ts 无 DOM/桥依赖，直跑）。
 *
 * 为什么钉这三件事：回包里的 col/len 是对**原始整行**的字符列，宿主展示文本可能被折帽截短——
 * 高亮越界钳位是"屏幕上指歪"的最短路径；截断档位是"没搜完演成没有更多"的诚实面；分组计数
 * 是结果头的脸。视图（SearchView.tsx）的渲染与 RPC 竞态归真机点验，这里只管判定。
 */
import { describe, it, expect } from 'vitest';
import {
  clampRange, splitHitText, groupRows, truncationKey, parseGlobs, replacePreviewOf, isReplaceReady,
  type SearchHitDto, type SearchReceiptDto,
} from '../../src/app/searchLogic';

const hit = (over: Partial<SearchHitDto> = {}): SearchHitDto =>
  ({ line: 1, col: 1, len: 4, text: 'wire x = a;', textTruncated: false, ...over });

const receipt = (over: Partial<SearchReceiptDto> = {}): SearchReceiptDto =>
  ({ results: [], matchCount: 0, truncated: false, truncatedReason: null, scannedFiles: 0, ...over });

describe('c1a 高亮范围钳位（clampRange）', () => {
  it('正常命中：1 起字符列折成 0 起 [start,end)', () => {
    expect(clampRange(6, 1, 'wire x = a;'.length)).toEqual([5, 6]);
  });
  it('整段落在截短可见窗外（超长行折帽后）：钳成空段＝不画高亮', () => {
    expect(clampRange(500, 4, 10)).toEqual([10, 10]);
  });
  it('半段越界：尾端钳进可见文本', () => {
    expect(clampRange(8, 10, 11)).toEqual([7, 11]);
  });
  it('坏形状防御：col<1 钳到行首、len 负数折空段（⛔ 让 slice 负数语义画出倒段）', () => {
    expect(clampRange(0, 4, 11)).toEqual([0, 3]);
    expect(clampRange(3, -2, 11)).toEqual([2, 2]);
  });
});

describe('c1b 命中行分段（splitHitText）', () => {
  it('普通命中切出 前普通/高亮/后普通 三段', () => {
    const segs = splitHitText(hit({ col: 1, len: 4, text: 'wire x = a;' }));
    expect(segs).toEqual([
      { text: 'wire', mark: true },
      { text: ' x = a;', mark: false },
    ]);
  });
  it('高亮在行尾＝两段（⛔ 塞一颗空尾段——React 空 span 噪音）', () => {
    const segs = splitHitText(hit({ col: 10, len: 2, text: 'wire x = a;' }));
    expect(segs).toEqual([
      { text: 'wire x = ', mark: false },
      { text: 'a;', mark: true },
    ]);
  });
  it('截短行里命中整段出窗＝只剩一段普通文本（高亮安静消失，⛔ 画歪）', () => {
    const segs = splitHitText(hit({ col: 401, len: 4, text: 'z'.repeat(400), textTruncated: true }));
    expect(segs).toEqual([{ text: 'z'.repeat(400), mark: false }]);
  });
});

describe('c1c 分组行（groupRows）', () => {
  it('保留宿主序、按行去重计数（同一行两处命中＝1 行 2 处）', () => {
    const r = receipt({ results: [
      { file: 'b.v', hits: [hit({ line: 3 }), hit({ line: 3, col: 9 })] },
      { file: 'a.v', hits: [hit({ line: 1 }), hit({ line: 7 })] },
    ] });
    const rows = groupRows(r);
    expect(rows.map((x) => x.file)).toEqual(['b.v', 'a.v']);   // ⛔ 前端重排——宿主序就是正本
    expect(rows[0].lineCount).toBe(1);
    expect(rows[0].hits.length).toBe(2);
    expect(rows[1].lineCount).toBe(2);
  });
});

describe('c1d 截断档位（truncationKey）', () => {
  it('没咬帽＝null（⛔ 把完整结果说出截断脸）', () => {
    expect(truncationKey(receipt())).toBeNull();
    expect(truncationKey(receipt({ truncated: false, truncatedReason: 'match' }))).toBeNull();
  });
  it('四颗帽各归各档', () => {
    for (const k of ['match', 'file', 'scan', 'bytes'] as const) {
      expect(truncationKey(receipt({ truncated: true, truncatedReason: k }))).toBe(k);
    }
  });
  it('truncated 真但档位认不出来＝null（⛔ 编一档假脸）', () => {
    expect(truncationKey(receipt({ truncated: true, truncatedReason: 'who_knows' }))).toBeNull();
  });
});

describe('B69 ⑤：parseGlobs／replacePreviewOf／isReplaceReady', () => {
  it('parseGlobs：逗号分隔＋逐项去空白去空（⛔ 造空 glob 给宿主）', () => {
    expect(parseGlobs('')).toEqual([]);
    expect(parseGlobs('src/**, *.v , ,**/*.json')).toEqual(['src/**', '*.v', '**/*.json']);
  });
  it('replacePreviewOf：spots＝全量命中数（截断照实 capped）', () => {
    expect(replacePreviewOf(receipt({ matchCount: 42, results: [{ file: 'a', hits: [] }], truncated: true })))
      .toEqual({ spots: 42, files: 1, capped: true });
    expect(replacePreviewOf(receipt({ matchCount: 0 }))).toEqual({ spots: 0, files: 0, capped: false });
  });
  it('isReplaceReady：快照 null＝闸关；逐键相等＝闸开；任一键漂＝闸关（⛔ 拿旧预览替新查询）', () => {
    const cur = { query: 'foo', opts: { caseSensitive: false, regex: true, wholeWord: false }, include: 'src/**', exclude: '' };
    expect(isReplaceReady(cur, null)).toBe(false);
    expect(isReplaceReady(cur, { query: 'foo', opts: { caseSensitive: false, regex: true, wholeWord: false }, include: 'src/**', exclude: '' })).toBe(true);
    for (const drift of [
      { ...cur, query: 'bar' },
      { ...cur, opts: { caseSensitive: true, regex: true, wholeWord: false } },
      { ...cur, opts: { caseSensitive: false, regex: false, wholeWord: false } },
      { ...cur, include: 'lib/**' },
      { ...cur, exclude: 'x' },
    ]) {
      expect(isReplaceReady(cur, drift), JSON.stringify(drift)).toBe(false);
    }
  });
});
