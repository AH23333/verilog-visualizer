/**
 * UI 拉齐批 B31 闸：输出面板自动跟尾——
 *  ① 钉尾判据（isAtTail：恰在尾/容差内/容差外/无溢出/卷顶）；
 *  ② 更新跟随闸（shouldFollowOnUpdate：钉住且非查找才跟——查找模式让路 B23）；
 *  ③ 接线钉（BottomPanel：import 同源／followTailRef⛔state／onScroll 记账／effect 守卫与依赖／⛔抢滚互斥）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAtTail, shouldFollowOnUpdate, FOLLOW_TAIL_EPS } from '../../src/app/outputFollow';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B31 ①：钉尾判据（isAtTail）', () => {
  it('恰在尾＝真；无溢出（scrollHeight ≤ clientHeight）＝恒真', () => {
    expect(isAtTail({ scrollTop: 900, clientHeight: 100, scrollHeight: 1000 })).toBe(true);
    expect(isAtTail({ scrollTop: 0, clientHeight: 100, scrollHeight: 100 })).toBe(true);
    expect(isAtTail({ scrollTop: 0, clientHeight: 120, scrollHeight: 100 })).toBe(true);
  });
  it('容差内（≤EPS px）算在尾；容差外＝松钉', () => {
    expect(FOLLOW_TAIL_EPS).toBe(4);
    expect(isAtTail({ scrollTop: 897, clientHeight: 100, scrollHeight: 1000 })).toBe(true);    // 差 3
    expect(isAtTail({ scrollTop: 896, clientHeight: 100, scrollHeight: 1000 })).toBe(true);    // 差 4＝恰咬界
    expect(isAtTail({ scrollTop: 895, clientHeight: 100, scrollHeight: 1000 })).toBe(false);   // 差 5＝出容差
    expect(isAtTail({ scrollTop: 0, clientHeight: 100, scrollHeight: 1000 })).toBe(false);     // 卷顶
  });
});

describe('B31 ②：更新跟随闸（shouldFollowOnUpdate）', () => {
  it('钉住且非查找＝跟；其余都让路', () => {
    expect(shouldFollowOnUpdate(true, false)).toBe(true);
    expect(shouldFollowOnUpdate(true, true)).toBe(false);    // 查找模式让路 B23 命中定位
    expect(shouldFollowOnUpdate(false, false)).toBe(false);  // 松钉不拽
    expect(shouldFollowOnUpdate(false, true)).toBe(false);
  });
});

describe('B31 ③：接线钉（BottomPanel）', () => {
  const view = readFile('src/app/BottomPanel.tsx');
  it('判据同源 outputFollow（⛔ tsx 里手写几何）', () => {
    expect(view).toContain("from './outputFollow'");
  });
  it('跟尾钉＝ref（⛔ state——onScroll 高频）＋onScroll 记账', () => {
    expect(view).toContain('const followTailRef = useRef(true);');
    expect(view).toContain('onScroll={(e) => { followTailRef.current = isAtTail(e.currentTarget); }}');
  });
  it('跟随 effect：守卫（tab/查找互斥）＋回到底＋依赖（snap/tab/outQuery）', () => {
    expect(view).toContain("if (tab !== 'output') return;");
    expect(view).toContain("shouldFollowOnUpdate(followTailRef.current, outQuery.trim() !== '')");
    expect(view).toContain('el.scrollTop = el.scrollHeight;');
    expect(view).toContain('[snap, tab, outQuery, channelRaw]');   // B62：channelRaw 进 deps＝agent/系统两路活体跟尾
  });
});
