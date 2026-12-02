/**
 * R667g（c29）：通知中心键盘焦点治理——四罪四修。
 *  ① 开盖焦点留在铃铛上（第一次 Tab 才进面板、第二次穿到 BODY，面板照悬）；
 *  ② Tab 无环：焦点一离开面板就落到背后标题栏/状态栏，面板仍在；
 *  ③ Esc 收单焦点掉 BODY（不还铃铛）；
 *  ④ 空列表仍长「全部清除」死钮（按下无反应）。
 * 尺法：`noticeTabTarget` 纯函数行为级（真 import 真跑）＋ StatusBar 接线源码钉
 * （node 无 jsdom——焦点真臂由桌面 CDP 幕验另证）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { noticeTabTarget } from '../../src/app/StatusBar';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667g ①：noticeTabTarget（Tab 环落点）', () => {
  it('空面板＝-1（焦点归面板自身，⛔ 无处可去就穿出去）', () => {
    expect(noticeTabTarget(0, -1, false)).toBe(-1);
    expect(noticeTabTarget(0, 0, true)).toBe(-1);
  });

  it('单停点＝原地绕（前进/后退都回自己）', () => {
    expect(noticeTabTarget(1, 0, false)).toBe(0);
    expect(noticeTabTarget(1, 0, true)).toBe(0);
    expect(noticeTabTarget(1, -1, false)).toBe(0);
    expect(noticeTabTarget(1, -1, true)).toBe(0);
  });

  it('多停点：前进到末尾回 0，后退到 0 回末尾（环闭合）', () => {
    expect(noticeTabTarget(3, 0, false)).toBe(1);
    expect(noticeTabTarget(3, 1, false)).toBe(2);
    expect(noticeTabTarget(3, 2, false)).toBe(0);
    expect(noticeTabTarget(3, 0, true)).toBe(2);
    expect(noticeTabTarget(3, 2, true)).toBe(1);
  });

  it('焦点暂不在面板内（-1）：Tab 进首颗，Shift+Tab 进末颗', () => {
    expect(noticeTabTarget(3, -1, false)).toBe(0);
    expect(noticeTabTarget(3, -1, true)).toBe(2);
  });
});

describe('R667g ②：StatusBell 接线钉', () => {
  const sb = read('src/app/StatusBar.tsx');

  it('开口焦点进面板：有行＝清除钮，空面＝面板（tabIndex -1）', () => {
    expect(sb, '铃铛/面板/清除三颗 ref').toContain('const bellRef = useRef<HTMLButtonElement | null>(null);');
    expect(sb).toContain('const panelRef = useRef<HTMLDivElement | null>(null);');
    expect(sb).toContain('const clearRef = useRef<HTMLButtonElement | null>(null);');
    expect(sb, '开口＝焦点进面板（⛔ 留在铃铛上）').toContain('(clearRef.current ?? panelRef.current)?.focus();');
    expect(sb, '面板可编程聚焦').toContain('tabIndex={-1}');
  });

  it('Tab 环：面板内拦 Tab＋落点走 noticeTabTarget（⛔ 穿到背后）', () => {
    expect(sb).toContain('onKeyDown={(e: ReactKeyboardEvent<HTMLDivElement>) => {');
    expect(sb).toContain("if (e.key !== 'Tab') return;");
    expect(sb, 'Tab 必须 preventDefault（面板在＝焦点不许出）').toContain('e.preventDefault();');
    expect(sb).toContain('noticeTabTarget(stops.length, idx, e.shiftKey)');
    expect(sb).toContain('if (next < 0) root.focus(); else stops[next]?.focus();');
  });

  it('Esc 收单＝先还焦铃铛再卸面板；卸载兜底也还焦', () => {
    expect(sb).toContain('const closeWithFocus = (): void => {');
    expect(sb, '先还焦再 setOpen（卸载后焦点⛔ 掉 BODY）').toContain('bellRef.current?.focus();');
    expect(sb).toContain('closeWithFocus();');
    expect(sb, '非 Esc 路径卸载兜底').toContain('if (panelRef.current?.contains(document.activeElement)) bellRef.current?.focus();');
  });

  it('空列表⛔ 长「全部清除」死钮', () => {
    expect(sb).toContain('{rows.length > 0 && (');
    expect(sb).toContain('ref={clearRef}');
    expect(sb, '清空后钮被卸＝焦点归面板（⛔ 掉 BODY，Tab 环断）').toContain('clearAllNotices(); panelRef.current?.focus();');
  });
});
