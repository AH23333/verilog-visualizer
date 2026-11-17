/**
 * 批次②：quick-open 文件域大脑（quickOpen.ts）的行为钉——走树预算帽/截断点名/MRU/排序，纯逻辑真跑。
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import {
  walkQuickOpenFiles, parseMru, touchMruList, mruWeight, rankQuickOpenItems, rankQuickOpenItemsDetailed,
  QUICKOPEN_MRU_CAP, QUICKOPEN_RENDER_CAP, mapWithConcurrency, QUICKOPEN_CONCURRENCY,
  type QuickOpenChildren,
} from '../../src/app/quickOpen';

/** 假树：目录路径 → childrenOf 形状回包（缺省＝空目录；rel 由路径拼出，逐字照宿主约定 '/' 分隔）。 */
function fakeTree(map: Record<string, { dirs?: string[]; files?: string[]; truncated?: boolean }>) {
  return async (path: string): Promise<QuickOpenChildren> => {
    const e = map[path] ?? {};
    return {
      dirs: (e.dirs ?? []).map((name) => ({ name, rel: path === '' ? name : `${path}/${name}` })),
      files: (e.files ?? []).map((name) => ({ name, rel: path === '' ? name : `${path}/${name}` })),
      truncated: e.truncated ?? false,
    };
  };
}

describe('walkQuickOpenFiles：真实文件树 + 四预算帽（search.rs 同款「咬下即停＋点名」）', () => {
  it('①小树全量走完：done・truncated=false・文件逐颗收齐', async () => {
    const scan = await walkQuickOpenFiles(fakeTree({
      '': { dirs: ['a', 'b'], files: ['top.v'] },
      a: { files: ['x.v', 'y.sv'] },
      b: { dirs: ['c'], files: ['z.md'] },
      'b/c': { files: ['deep.v'] },
    }));
    expect(scan.done).toBe(true);
    expect(scan.truncated).toBe(false);
    expect(scan.truncatedReason).toBeNull();
    expect([...scan.files].sort()).toEqual(['a/x.v', 'a/y.sv', 'b/c/deep.v', 'b/z.md', 'top.v']);
  });

  it('②跳目录集＝scan_rels 同把尺：.git/node_modules/dist/target 不 descend（快开＝搜索族）', async () => {
    const scan = await walkQuickOpenFiles(fakeTree({
      '': { dirs: ['.git', 'node_modules', 'dist', 'target', 'keep'], files: ['a.v'] },
      '.git': { files: ['config'] },
      node_modules: { files: ['evil.v'] },
      dist: { files: ['gen.v'] },
      target: { files: ['out.v'] },
      keep: { files: ['b.v'] },
    }));
    expect(scan.files).toEqual(['a.v', 'keep/b.v']);
  });

  it('③文件帽咬下＝硬停＋truncatedReason="files"（部分批照收，⛔ 静默截断冒充完整）', async () => {
    const scan = await walkQuickOpenFiles(
      fakeTree({ '': { files: ['f1', 'f2', 'f3', 'f4', 'f5'] } }),
      { caps: { fileCap: 3 } },
    );
    expect(scan.truncated).toBe(true);
    expect(scan.truncatedReason).toBe('files');
    expect(scan.files).toEqual(['f1', 'f2', 'f3']);
  });

  it('④目录帽咬下＝truncatedReason="dirs"', async () => {
    const scan = await walkQuickOpenFiles(
      fakeTree({
        '': { dirs: ['a', 'b', 'c'] },
        a: { dirs: ['a1'] }, b: { dirs: ['b1'] }, c: { dirs: ['c1'] },
      }),
      { caps: { dirCap: 2 } },
    );
    expect(scan.truncatedReason).toBe('dirs');
  });

  it('⑤深度帽＝SCAN_DEPTH 同数：第 9 层目录的文件不收，truncatedReason="depth"', async () => {
    // d0..d8 各一层：d8 的 rel 有 9 段——其文件段数 10 > SCAN_DEPTH(9)＝越界。
    const map: Record<string, { dirs?: string[]; files?: string[] }> = {};
    let path = '';
    for (let i = 0; i < 9; i++) {
      const name = `d${i}`;
      const child = path === '' ? name : `${path}/${name}`;
      map[path] = { dirs: [name] };
      path = child;
    }
    map[path] = { files: ['too_deep.v'] };
    const scan = await walkQuickOpenFiles(fakeTree(map));
    expect(scan.files).toEqual([]);
    expect(scan.truncatedReason).toBe('depth');
  });

  it('⑥宿主单目录帽（childrenOf truncated）＝truncatedReason="entries"（局部注，不硬停）', async () => {
    const scan = await walkQuickOpenFiles(fakeTree({
      '': { dirs: ['sub'], files: ['a.v'], truncated: true },
      sub: { files: ['b.v'] },
    }));
    expect(scan.files).toEqual(['a.v', 'sub/b.v']);   // 没停——其余层照收
    expect(scan.truncated).toBe(true);
    expect(scan.truncatedReason).toBe('entries');
  });

  it('⑦硬停优先点名：文件帽与单目录帽同踩＝"files"（停走那颗是主犯）', async () => {
    const scan = await walkQuickOpenFiles(
      fakeTree({ '': { files: ['f1', 'f2', 'f3'], truncated: true } }),
      { caps: { fileCap: 2 } },
    );
    expect(scan.truncatedReason).toBe('files');
  });

  it('⑧onBatch 增量交新（每波一颗；并集＝files）', async () => {
    const batches: string[][] = [];
    const scan = await walkQuickOpenFiles(
      fakeTree({ '': { dirs: ['a', 'b'], files: ['top.v'] }, a: { files: ['x.v'] }, b: { files: ['y.v'] } }),
      { onBatch: (b) => batches.push(b) },
    );
    expect(batches.flat().sort()).toEqual([...scan.files].sort());
    expect(batches.length).toBeGreaterThanOrEqual(1);
  });

  it('⑨取消＝done=false＋已收照交（换工程⛔ 旧根回流当新根）', async () => {
    let calls = 0;
    const scan = await walkQuickOpenFiles(
      async (p) => { calls++; return fakeTree({ '': { dirs: ['a'], files: ['t.v'] }, a: { files: ['x.v'] } })(p); },
      { isCancelled: () => calls >= 1 },
    );
    expect(scan.done).toBe(false);
  });
});

describe('MRU：台账纯函数（存储读写住调用方）', () => {
  it('⑩parseMru：坏档/非数组/混型＝兜底清洗（⛔ 抛出炸壳）', () => {
    expect(parseMru(null)).toEqual([]);
    expect(parseMru('{坏 json')).toEqual([]);
    expect(parseMru('{"a":1}')).toEqual([]);
    expect(parseMru('["ok",3,null,"two"]')).toEqual(['ok', 'two']);
  });
  it('⑪touchMruList：去重前移＋帽裁尾', () => {
    expect(touchMruList(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(touchMruList(['a', 'b'], 'new')).toEqual(['new', 'a', 'b']);
    const long = touchMruList(Array.from({ length: QUICKOPEN_MRU_CAP }, (_, i) => `x${i}`), 'top');
    expect(long).toHaveLength(QUICKOPEN_MRU_CAP);
    expect(long[0]).toBe('top');
    expect(long).not.toContain(`x${QUICKOPEN_MRU_CAP - 1}`);
  });
  it('⑫mruWeight：名次 0→3 递减到 1，名次 3 外＝0（帽 3＝⛔ 掀翻一次连续命中的加权）', () => {
    const list = ['m0', 'm1', 'm2', 'm7'];
    expect(mruWeight('m0', list)).toBe(3);
    expect(mruWeight('m1', list)).toBe(2);
    expect(mruWeight('m2', list)).toBe(1);
    expect(mruWeight('m7', list)).toBe(0);
    expect(mruWeight('absent', list)).toBe(0);
  });
});

describe('rankQuickOpenItems：模糊＋MRU＋渲染预算', () => {
  const items = [
    { group: '文件', title: 'src/counter.v' },
    { group: '文件', title: 'src/alu.v', weight: 3 },
    { group: '文档', title: 'docs/design.md' },
  ];
  it('⑬空查询＝MRU 序（weight 降序、同值保原序——⛔ 每拍顺序抖）', () => {
    expect(rankQuickOpenItems(items, '').map((x) => x.title)).toEqual(['src/alu.v', 'src/counter.v', 'docs/design.md']);
    expect(rankQuickOpenItems(items, '   ').map((x) => x.title)).toEqual(['src/alu.v', 'src/counter.v', 'docs/design.md']);
  });
  it('⑭查询＝fuzzyScore＋weight 同池排序；不命中剔除', () => {
    const hit = rankQuickOpenItems(items, 'alu');
    expect(hit.map((x) => x.title)).toEqual(['src/alu.v']);
    expect(rankQuickOpenItems(items, 'zzzzq')).toEqual([]);
  });
  it('⑮MRU 只抬手不掀桌：弱匹配＋满上 weight ⛔ 压过强匹配；同分时 weight 说了算', () => {
    const pool = [
      { group: '文件', title: 'mycircuit/counter.v', weight: 3 },   // 弱（首字符不在词首）＋最近用过
      { group: '文件', title: 'counter.v' },                         // 强（连续＋词首）
    ];
    expect(rankQuickOpenItems(pool, 'cou')[0]!.title).toBe('counter.v');
    const tied = [
      { group: '文件', title: 'counter.v' },
      { group: '文件', title: 'counter.v', weight: 3 },
    ];
    expect(rankQuickOpenItems(tied, 'cou')[0]!.weight).toBe(3);
  });
  it('⑯渲染预算＝前 N 裁（⛔ 把整棵清单塞进 cmdk DOM）', () => {
    const many = Array.from({ length: QUICKOPEN_RENDER_CAP + 50 }, (_, i) => ({ group: '文件', title: `f${i}` }));
    expect(rankQuickOpenItems(many, '')).toHaveLength(QUICKOPEN_RENDER_CAP);
    expect(rankQuickOpenItems(many, 'f')).toHaveLength(QUICKOPEN_RENDER_CAP);
  });
});

describe('rankQuickOpenItemsDetailed（hunt-命令面板 C3：total＝截断前真数——渲染帽裁掉多少才有得说）', () => {
  const pool = Array.from({ length: QUICKOPEN_RENDER_CAP + 50 }, (_, i) => ({ group: '文件', title: `f${i}` }));

  it('⑰空查询：total＝全量（未裁的 MRU 序全清单），items＝前 N', () => {
    const r = rankQuickOpenItemsDetailed(pool, '');
    expect(r.items).toHaveLength(QUICKOPEN_RENDER_CAP);
    expect(r.total).toBe(pool.length);
    expect(rankQuickOpenItemsDetailed(pool, '   ').total).toBe(pool.length);   // 全空格同空查询
  });
  it('⑱非空查询：total＝命中颗数（⛔ 截后数——截断注拿它组「共 M」）', () => {
    const r = rankQuickOpenItemsDetailed(pool, 'f1');
    expect(r.total).toBeGreaterThan(0);
    expect(r.items.length).toBeLessThanOrEqual(QUICKOPEN_RENDER_CAP);
    // total 与「未截的完整有序清单」同长——切到 total 长度即全量
    expect(rankQuickOpenItemsDetailed(pool, 'f1', r.total).items).toHaveLength(r.total);
  });
  it('⑲兼容面：rankQuickOpenItems ≡ Detailed.items（旧调用点逐字同款）', () => {
    const q = 'f2';
    expect(rankQuickOpenItems(pool, q)).toEqual(rankQuickOpenItemsDetailed(pool, q).items);
    expect(rankQuickOpenItems(pool, '')).toEqual(rankQuickOpenItemsDetailed(pool, '').items);
  });
  it('⑳MRU 量纲实证（hunt C1 注释修正的凭据）：帽 3 ＝ 一次连续命中的加权——分差 <4 时最近用过的**真**赢', () => {
    // 真数验算（打分核＝fuzzyScan：基础+1/连续+3/词首+2/大小写完全一致+1——全小写 query 每字符自带 +1）：
    // A '文件 zab' ← query 'ab'：a(at 4 非词首) 1+1=2、b(at 5 连续) 1+3+1=5 → fuzzy=7
    // B '文件 aXXb' ← query 'ab'：a(at 3 空格后词首) 1+2+1=4、b(at 6 非连续) 1+1=2 → fuzzy=6，MRU rank0 加 3＝9
    // 7 < 9：「质量相当（差 <4）」时 MRU 掀翻——旧注释「帽 3 小于连续命中加权（+3）⛔ 掀翻」是假话
    // （3＝3 相等）。本钉钉的是**现状行为**（设计取舍在案〔KNOWN_ISSUES 三-小瑕疵〕，帽降 2 留裁决）。
    const A = { group: '文件', title: 'zab' };
    const B = { group: '文件', title: 'aXXb', weight: 3 };
    const ranked = rankQuickOpenItemsDetailed([A, B], 'ab');
    expect(ranked.items.map((x) => x.title)).toEqual(['aXXb', 'zab']);
    // 对照组：B 摘掉 MRU＝fuzzy 6 < A 的 7——掀翻的推力**就是**那 +3（⛔ 冤枉 fuzzy 排序本身）
    const noMru = rankQuickOpenItemsDetailed([A, { group: '文件', title: 'aXXb' }], 'ab');
    expect(noMru.items.map((x) => x.title)).toEqual(['zab', 'aXXb']);
    // 边界：分差 ≥4 才掀不翻——'文件 abc' query 'abc'＝词首 4＋连续 5＋连续 5＝14；
    // 'aXXbXXc' fuzzy 4+2+2=8＋MRU 3＝11 < 14——真强匹配 MRU 压不动
    const strong = { group: '文件', title: 'abc' };
    const weakMru = { group: '文件', title: 'aXXbXXc', weight: 3 };
    expect(rankQuickOpenItemsDetailed([strong, weakMru], 'abc').items[0]!.title).toBe('abc');
  });
});

/* ── R497（wb42 J-2）：mapWithConcurrency——读文件阶段的并发纪律（与 BFS 走树同把尺） ── */
describe('mapWithConcurrency：带帽有序 map', () => {
  it('顺序保持（输出序＝输入序——Promise.all.map 同契约）', async () => {
    const out = await mapWithConcurrency([3, 1, 2], 2, async (n) => {
      await new Promise((r) => setTimeout(r, (4 - n) * 5));   // 故意乱序落定
      return n * 10;
    });
    expect(out).toEqual([30, 10, 20]);
  });
  it('峰值并发恰好吃满帽不越帽（100 项帽 8——2 万文件瞬时 2 万枪的正修）', async () => {
    let inflightNow = 0;
    let peak = 0;
    const items = Array.from({ length: 100 }, (_, i) => i);
    await mapWithConcurrency(items, QUICKOPEN_CONCURRENCY, async (n) => {
      inflightNow++;
      peak = Math.max(peak, inflightNow);
      await new Promise((r) => setTimeout(r, 2));
      inflightNow--;
      return n;
    });
    expect(peak).toBe(QUICKOPEN_CONCURRENCY);            // 不亏吞吐
    expect(peak).toBeLessThanOrEqual(QUICKOPEN_CONCURRENCY);   // 不越帽
  });
  it('items 少于 limit 不放空枪；空数组直回空', async () => {
    expect(await mapWithConcurrency([1], QUICKOPEN_CONCURRENCY, async (n) => n + 1)).toEqual([2]);
    expect(await mapWithConcurrency<number, number>([], QUICKOPEN_CONCURRENCY, async (n) => n)).toEqual([]);
  });
});
