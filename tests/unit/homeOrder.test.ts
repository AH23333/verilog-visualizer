/**
 * 欢迎页「根层优先」呈现序钉（P2 定案：2403 颗时宿主字典序让 src/blk… 全排在根层 top.v 前——
 * 根层文件被埋到清单帽外连「展开其余」都够不着；改法＝根层优先排序＋截断时给直达入口）。
 * ① rootFirst 纯算子（根层先、同层稳定、只动呈现）；
 * ② Home 接线钉（两节都走 rootFirst＋截断句带直达路）；
 * ③ 反向自证面：钉咬得住「回到字典序原样」的倒退。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rootFirst } from '../../src/app/homeOrder';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('P2 ①：rootFirst 纯算子', () => {
  it('根层文件排到所有嵌套档之前（P2 现场：src/blk… 字典序全压 top.v）', () => {
    // 宿主字典序原样（scan_rels 字典序——嵌套路径排前正是那口锅）
    const hostOrder = ['src/blk00_m0.v', 'src/blk00_m1.v', 'top.v'];
    expect(rootFirst(hostOrder)).toEqual(['top.v', 'src/blk00_m0.v', 'src/blk00_m1.v']);
  });
  it('同层保持宿主原序（稳定——⛔ 再发明字母序）', () => {
    const hostOrder = ['b/top.v', 'a/top.v', 'z.v', 'y.v', 'a/deep/x.v'];
    expect(rootFirst(hostOrder)).toEqual(['z.v', 'y.v', 'b/top.v', 'a/top.v', 'a/deep/x.v']);
  });
  it('多层按深度升序（浅层先——0 层＜1 层＜2 层）', () => {
    expect(rootFirst(['a/b/c.v', 'a/b.v', 'c.v'])).toEqual(['c.v', 'a/b.v', 'a/b/c.v']);
  });
  it('空/单颗/已根层＝原样（no-op 不炸）', () => {
    expect(rootFirst([])).toEqual([]);
    expect(rootFirst(['only.v'])).toEqual(['only.v']);
    expect(rootFirst(['a.v', 'b.v'])).toEqual(['a.v', 'b.v']);
  });
  it('⛔ 改原数组（纯函数——新数组返回）', () => {
    const src = ['d/x.v', 'a.v'];
    const out = rootFirst(src);
    expect(src).toEqual(['d/x.v', 'a.v']);
    expect(out).not.toBe(src);
  });
});

describe('P2 ②：Home 接线钉', () => {
  const home = readFile('src/app/Home.tsx');
  it('两节清单都走 rootFirst（源码节＋文档节——⛔ 只修一节）', () => {
    expect(home).toContain("import { rootFirst } from './homeOrder';");
    expect(home).toContain('allSrc ? rootFirst(sources) : rootFirst(sources).slice(0, CARDS_MAX)');
    expect(home).toContain('allDocs ? rootFirst(docs) : rootFirst(docs).slice(0, CARDS_MAX)');
  });
  it('截断句带直达路（帽外的排序变不出来——资源管理器树／Ctrl+P 走全量真树）', () => {
    expect(home).toContain('没在这一批里的，左侧资源管理器树与 Ctrl+P 快开都能直达全量');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'工程里的文件比这更多——这次只读出前 {n} 份（达到读取上限）；没在这一批里的，左侧资源管理器树与 Ctrl+P 快开都能直达全量。'");
    // Home 不再用无直达路的旧短句（旧句留着——侧栏节尾诚实注 IdeShell L2710 是合法同住客，⛔ 连坐摘键）
    expect(home).not.toContain("（清单帽）。', { n:");
  });
  it('颗数真话照旧吃宿主 total/truncated（排序 ⛔ 冒充扩帽——R172 判据不动）', () => {
    expect(home).toContain("t('共 {total} 份，这里列出 {shown} 份', { total, shown })");
    expect(home).toContain('info?.truncated &&');
  });
});
