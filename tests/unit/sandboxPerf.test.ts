// 审查 C6：渲染期全量扫描的实测面（先量后改，⛔ 凭感觉加 memo）。
// 夹具：2000 文件 / 500 目录（buildFolderTree）与 500 器件（hierarchyTree 同形计算——
// 那颗是 SandboxCanvas 渲染体里的 IIFE 拆不出来，这里逐字复刻同一套算法量算力档）。
// 实测（2026-11-04 本机）：0.667ms／0.018ms 单次——亚毫秒级，加 memo 不值得（C6 实测后降级不改）。
// 留下的理由＝量级哨兵（⛔ 精确门槛）：哪天有人把它写成 O(n²)（比如内层嵌 find/scan），
// 50ms／5ms 这两颗 ~75×/270× 余量的帽会红；正常机器快慢漂移够不着它。
import { describe, it, expect } from 'vitest';
import { buildFolderTree } from '../../src/components/SandboxFileTree';

function fakeFiles(n: number, dirs: number) {
  const folders: string[] = [];
  for (let i = 0; i < dirs; i++) folders.push(`d${i % 50}/sub${Math.floor(i / 50)}`);
  const files = [];
  for (let i = 0; i < n; i++) files.push({ id: `f${i}`, name: `${folders[i % dirs.length]}/cell${i}.djs`, graphJson: '{}', updatedAt: i });
  return { files, folders: [...new Set(folders)] };
}

// hierarchyTree 的逐字复刻（SandboxCanvas.tsx 渲染体 IIFE——type 分组＋按颗数排序）。
function hierarchyOf(types: string[]) {
  const byType = new Map<string, number>();
  let links = 0;
  for (const ty of types) {
    if (ty === 'link') { links++; continue; }
    byType.set(ty, (byType.get(ty) ?? 0) + 1);
  }
  return Array.from(byType.entries()).map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n);
}

describe('C6 实测：渲染期全量扫描的算力档', () => {
  it('buildFolderTree × 2000 档 / 500 夹', () => {
    const { files, folders } = fakeFiles(2000, 500);
    buildFolderTree(files, folders);   // 预热
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) buildFolderTree(files, folders);
    const ms = (performance.now() - t0) / 200;
    console.log(`[C6] buildFolderTree(2000档/50夹) 单次 ${ms.toFixed(3)} ms`);
    expect(ms).toBeLessThan(50);   // 量级哨兵（实测 0.667ms，75× 余量）：O(n²) 劣化当场红，机器快慢不红
  });

  it('hierarchyTree 同形计算 × 500 器件', () => {
    const types = Array.from({ length: 500 }, (_, i) => (i % 7 === 0 ? 'link' : `gate${i % 23}`));
    hierarchyOf(types);
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) hierarchyOf(types);
    const ms = (performance.now() - t0) / 2000;
    console.log(`[C6] hierarchyTree(500 器件) 单次 ${ms.toFixed(3)} ms`);
    expect(ms).toBeLessThan(5);   // 量级哨兵（实测 0.018ms，270× 余量）
  });
});
