/**
 * R497 P0-8（wb34 UI 全面深度审查）：布局记忆键按工程根分档＋Dockview 延迟挂载＋pagehide 冲账。
 * 由来：LAYOUT_KEY 全局单键——nonSelfAliveSnapshot 证明多窗在场 ⇒ 窗 A 的布局盖掉窗 B；
 * 冷启动还会回放属于别的工程的格（读盘失败横幅）。修法：键按 projectRoot 加后缀；根未到
 * （bridgeStatus 未结算）⛔ 回放——Dockview 挂载等 statusKnown，onReady 那拍根在手；
 * 无壳（getVsCodeApiOrNull 空——纯 web 形）根永远不会到＝放行挂载（none 档）。
 * 防抖写盘撞关窗（300ms timer 未到点 pagehide 先来）＝最后一改白摆——pagehide 冲账。
 * 孤儿格逐个校验未做（wb34 修法后半）：键分档后跨工程回放结构性不可能；逃生舱面板（工程外
 * 合法在途）按路径前缀逐格 surgery 会误杀——裁决记 docs/wb-found/44 号档，⛔ 静默截断。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('P0-8：布局键按工程根分档（多窗互相覆盖/冷启动回放别工程的格）', () => {
  const src = read('src/app/IdeShell.tsx');
  it('键名册：LAYOUT_KEY 基名＋layoutKeyFor 根后缀（无根＝none 档）', () => {
    expect(src).toContain("const LAYOUT_KEY = 'vvh.wb.layout'");
    expect(src).toContain("const layoutKeyFor = (root: string | null | undefined): string => LAYOUT_KEY + ':' + (root || 'none');");
  });
  it('读写都走分档键（⛔ 裸 LAYOUT_KEY 直读写回潮＝全局单键病复发）', () => {
    expect(src).toContain('localStorage.getItem(layoutKeyFor(status?.projectRoot))');
    expect(src).toContain('localStorage.setItem(layoutKeyFor(status?.projectRoot), JSON.stringify(api.toJSON()))');
    expect(src).not.toContain('localStorage.getItem(LAYOUT_KEY)');
    expect(src).not.toContain('localStorage.setItem(LAYOUT_KEY,');
  });
  it('Dockview 挂载等根到（statusKnown——onReady 那拍根在手，回放读对档）＋无壳放行', () => {
    expect(src).toContain('const [statusKnown, setStatusKnown] = useState(false);');
    expect(src).toContain('setStatusKnown(true);');
    expect(src).toContain('{statusKnown && <DockviewReact');
    expect(src).toContain("if (!getVsCodeApiOrNull()) { setStatusKnown(true); return; }");
  });
  it('写盘效应按根重订（换根换键）＋pagehide 冲账（防抖 300ms 撞关窗＝最后一改白摆）', () => {
    expect(src).toContain("window.addEventListener('pagehide', flush);");
    expect(src).toMatch(/\}, \[api, status\?\.projectRoot\]\);/);
  });
});

describe('R532·U8：换根布局保写＋守卫＋回放（关格潮毁旧档/新根存档从不回放）', () => {
  const src = read('src/app/IdeShell.tsx');
  it('保写：applyRootSwap 关格潮前把旧根布局同步冲账落旧键（statusRootRef 镜像——[] 闭包腿 ⛔ 焊死首渲染 null）', () => {
    expect(src).toContain('const statusRootRef = useRef<string | null | undefined>(undefined);');
    expect(src).toContain('statusRootRef.current = status?.projectRoot;');
    expect(src).toContain('localStorage.setItem(layoutKeyFor(statusRootRef.current), JSON.stringify(a.toJSON()))');
    // 顺序钉：保写在关格潮之前（之后写＝「只欢迎格」的脸盖旧键）
    const swapFn = src.indexOf('const applyRootSwap');
    const saveAt = src.indexOf('localStorage.setItem(layoutKeyFor(statusRootRef.current)', swapFn);
    expect(saveAt).toBeGreaterThan(swapFn);
    expect(saveAt).toBeLessThan(src.indexOf('suspendClosed', swapFn));
  });
  it('守卫：布守卫在关格潮前；写腿（防抖尾巴/pagehide/效应重订首写）进场先查守卫', () => {
    const swapFn = src.indexOf('const applyRootSwap');
    const armAt = src.indexOf('rootSwapGuard.current = true;', swapFn);
    expect(armAt).toBeGreaterThan(swapFn);
    expect(armAt).toBeLessThan(src.indexOf('suspendClosed', swapFn));
    const writeFn = src.indexOf('const write = (): void => {');
    const guardAt = src.indexOf('if (rootSwapGuard.current) return;', writeFn);
    expect(guardAt).toBeGreaterThan(writeFn);
    expect(guardAt).toBeLessThan(src.indexOf('localStorage.setItem(layoutKeyFor(status?.projectRoot)', writeFn));
  });
  it('回放臂：住 status 读数腿（新根读数到手当场揭守卫＋回放；守卫不在场＝日常读数 ⛔ 碰布局）', () => {
    expect(src).toContain('const replayRootSwapLayout = (root: string | null | undefined): void => {');
    expect(src).toContain('if (!rootSwapGuard.current) return;');
    expect(src).toContain('rootSwapGuard.current = false;');
    expect(src).toContain('localStorage.getItem(layoutKeyFor(root))');
    expect(src).toContain('replayRootSwapLayout(s.projectRoot)');
    expect(src).toContain('replayRootSwapLayout(undefined)');
  });
  it('回放校验同 onReady 形（object＋panels 数组＋非空；坏档＝保持欢迎格 ⛔ 炸壳）', () => {
    const fnAt = src.indexOf('const replayRootSwapLayout');
    const body = src.slice(fnAt, src.indexOf('\n  };', fnAt) + 5);
    expect(body).toContain('Array.isArray(layout.panels) && layout.panels.length > 0');
    expect(body).toContain('a.fromJSON(layout)');
    expect(body).toContain('try {');
  });
  it('status 读数腿序号守卫（换根窗内更早发出的旧根读数回包 ⛔ 竞写新根回放——listSeq 同款纪律）', () => {
    expect(src).toContain('const statusReadSeq = useRef(0);');
    expect(src).toContain('const myStatus = ++statusReadSeq.current;');
    expect(src).toContain('statusReadSeq.current === myStatus');
  });
});
