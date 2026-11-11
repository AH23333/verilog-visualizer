// F4（#12）对拍翼：sidecar `formatContextBlock`（opencode-agent.mjs）的 JS 正本输出逐字钉——
// 同一串字面在 cargo `f4_context_block_mirrors_the_sidecar` 钉 Rust 镜像＝两壳同文对拍
// （一边改了另一边红；改两边＝两颗断言同编缉）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { formatContextBlock } from '../../sidecar/opencode-agent.mjs';

describe('F4 对拍：sidecar formatContextBlock（JS 正本）逐字钉——同串字面在 cargo 钉 Rust 镜像', () => {
  it('样例A（全件：focus＋选区＋树＋最近改动）', () => {
    const a = formatContextBlock({
      focus: { path: 'top.v', selection: { startLine: 3, endLine: 5, text: 'assign x=1;', truncated: false } },
      tree: { files: ['a.v', 'b.djs'], truncated: false },
      recentChanges: 'M a.v',
    })!;
    expect(a, '样例A 采到现场＝⛔ null（null 会让下面两句读空）').not.toBeNull();
    expect(a.block, '块逐字（与 Rust 镜像同文——分家＝两壳两副排版）').toBe('[工作现场·随行]\n当前文件：top.v\n选中 3–5 行：\n```\nassign x=1;\n```\n工程文件 2 颗：\na.v\nb.djs\n最近改动（上一轮到这轮之间的净账）：\nM a.v');
    expect(a.summary).toBe('当前文件 top.v・选区 3–5 行・工程树 2 颗・最近改动 1 行');
  });

  it('样例B（树截断注）', () => {
    const b = formatContextBlock({ tree: { files: ['x.v'], truncated: true, truncatedBy: 'files' } })!;
    expect(b, '样例B 采到现场＝⛔ null').not.toBeNull();
    expect(b.block).toBe('[工作现场·随行]\n工程文件 1 颗（截断——文件超 200 颗帽，只列前 1 颗）：\nx.v');
    expect(b.summary).toBe('工程树 1 颗');
  });

  it('样例C（空⇒null——没采到现场⛔ 编一块）', () => {
    expect(formatContextBlock({})).toBeNull();
    expect(formatContextBlock(null)).toBeNull();
  });
});
