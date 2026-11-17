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
