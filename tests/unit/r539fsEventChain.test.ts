// R539（2026-11-22）：19 号档 fs 事件链批 E12 的源码钉册——
//  · E12（搜索失效腿）：fsChanged 扇出四腿（reload 防抖/quickDirty/invalidateSymbolIndex/
//    notifyFsTick）无搜索腿——外部改盘后命中集是旧盘面的照片（点陈旧行号/死档还挂清单），
//    旧形只有换根才清会话。修法＝扇出第五腿（有回包才抬 stale 旗，⛔ 清结果）＋SearchView
//    横幅照实说＋一键重搜＋新回包落地即清。
//  · 行为级红在 node（无 jsdom）不可达（腿住 IdeShell 的 window message effect）：红见证＝
//    本册源码钉＋变异刀（摘腿→钉红、还原→复绿）。E11（Rust 收账循环 Err 支）行为级红在
//    cargo 侧（main.rs fs_watch_tests::watch_loop_* 两测试）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string): string => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

describe('r19 E12：fsChanged 扇出第五腿（IdeShell——搜索会话抬 stale 旗）', () => {
  const shell = read('src/app/IdeShell.tsx');

  it('腿住在 onFsChanged 处理器内、notifyFsTick 之后；有回包才抬、已抬不重复 setState', () => {
    const handlerAt = shell.indexOf('const onFsChanged = ');
    const listenAt = shell.indexOf("window.addEventListener('message', onFsChanged)");
    const tickAt = shell.indexOf('notifyFsTick();', handlerAt);
    const legAt = shell.indexOf('setSearchSession((s) => (s.receipt && !s.stale ? { ...s, stale: true } : s));');
    expect(handlerAt, 'fsChanged 处理器在场').toBeGreaterThan(-1);
    expect(listenAt, '处理器已挂监听').toBeGreaterThan(-1);
    expect(tickAt, '清单/对账腿在场（第五腿的邻居——同一扇出簇）').toBeGreaterThan(handlerAt);
    expect(listenAt).toBeGreaterThan(tickAt);
    expect(legAt, '搜索失效腿在场（fsChanged 扇出第五腿——E12 正身）').toBeGreaterThan(tickAt);
    expect(legAt, '腿住在处理器挂监听之前（每拍都走到，视图开合无关）').toBeLessThan(listenAt);
  });
});

describe('r19 E12：SearchView 会话 stale 旗（默认关；新回包落地即清；横幅照实说）', () => {
  const view = read('src/app/SearchView.tsx');

  it('SearchSession 带 stale 字段，缺省 false（EMPTY 同步）', () => {
    expect(view, '会话字段在场').toContain('stale: boolean;');
    const emptyAt = view.indexOf('export const EMPTY_SEARCH_SESSION');
    const empty = view.slice(emptyAt, view.indexOf('};', emptyAt));
    expect(empty, 'EMPTY 缺省关').toContain('stale: false,');
  });

  it('新回包落地即清旗（stale 恒跟随最新盘面）；空查询清台也清旗', () => {
    expect(view, '回包落地清旗').toContain('onPatch({ receipt: r, busy: false, stale: false });');
    expect(view, '空查询清台清旗').toContain('onPatch({ receipt: null, error: null, busy: false, runStamp: null, stale: false });');
  });

  it('横幅：有回包＋已抬旗＋不在搜＝照实说＋一键重搜（⛔ 偷偷清结果）', () => {
    const condAt = view.indexOf('{session.receipt && session.stale && !session.busy && (');
    expect(condAt, '陈旧横幅显示条件在场').toBeGreaterThan(-1);
    const block = view.slice(condAt, view.indexOf('</p>', condAt));
    expect(block, '横幅带测试锚').toContain('data-workbench-search-stale');
    expect(block, '重搜钮带测试锚').toContain('data-workbench-search-stale-refresh');
    expect(block, '横幅照实说（外部改盘＝结果可能过期）').toContain("t('工程文件已变动——结果可能过期。')");
    expect(block, '一键重搜接 run（照实刷新，⛔ 本地改账装新鲜）').toContain('onClick={() => run(session.query, session.opts)}');
  });

  it('i18n：两条新文案都有英文项（i18n 闸）', () => {
    const en = read('src/i18n/en.ts');
    expect(en, '横幅文案英文项').toContain("'工程文件已变动——结果可能过期。':");
    expect(en, '重搜钮文案英文项').toContain("'重新搜索':");
  });
});
