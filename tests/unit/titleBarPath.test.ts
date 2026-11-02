/**
 * R421 测试面补齐：TitleBar 的两颗路径 helper——`plain`（`\\?\` verbatim 前缀代擦，R371
 * 防御腿）与 `projectBasename`（command center 念的工程名）。此前只有 ideShell.test.ts 的
 * 源码文本断言摸过拖拽门，两颗 helper 的行为面（正/反斜杠混排、尾斜杠、空串回落）从未跑过。
 * 产品侧改动＝`plain` 从组件体提到模块级＋`projectBasename` 提出（JSX 原表达式逐字搬家）；
 * tauri window/desktop 桥全 mock（⛔ 真桥进射程・⛔ 起 DOM——只测这两颗纯函数）。
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeStatus: vi.fn(() => Promise.resolve({ projectRoot: '' })),
}));

import { plain, projectBasename } from '../../src/app/TitleBar';

describe('plain：`\\?\` verbatim 前缀代擦（正主＝main.rs strip_verbatim，这颗是防御）', () => {
  it('①带前缀的 Windows 路径：擦掉前 4 字符（`\\`?`\\`）', () => {
    expect(plain('\\\\?\\D:\\proj')).toBe('D:\\proj');
    expect(plain('\\\\?\\C:\\Users\\u\\p')).toBe('C:\\Users\\u\\p');
  });
  it('②普通路径原样过——⛔ 误伤中间出现的同形串（判据锚在 ^）', () => {
    expect(plain('C:\\proj')).toBe('C:\\proj');
    expect(plain('D:\\a\\\\?\\b')).toBe('D:\\a\\\\?\\b');
  });
  it('③整串就是前缀＝擦成空串（调用方 rootPath 在场才走到这——诚实形态）', () => {
    expect(plain('\\\\?\\')).toBe('');
    expect(plain('')).toBe('');
  });
});

describe('projectBasename：command center 那格念的工程名', () => {
  it('④正反斜杠混排都认——末段＝最后一个分隔符之后', () => {
    expect(projectBasename('D:\\proj\\sub')).toBe('sub');
    expect(projectBasename('/home/u/proj')).toBe('proj');
    expect(projectBasename('D:/mix\\path')).toBe('path');
  });
  it('⑤尾斜杠滤空段后仍念真名（宿主 root 带不带尾杠都不花脸）', () => {
    expect(projectBasename('D:\\proj\\')).toBe('proj');
    expect(projectBasename('/home/u/proj/')).toBe('proj');
  });
  it('⑥无分隔符＝整串即名；空串回落空（⛔ 抛 undefined 上屏）', () => {
    expect(projectBasename('solo')).toBe('solo');
    expect(projectBasename('')).toBe('');
  });
});
