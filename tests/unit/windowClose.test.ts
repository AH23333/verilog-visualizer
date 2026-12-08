/**
 * 关窗回归：系统 CloseRequested 回调里⛔ 再走 IPC vvh_window_control close——
 * 第二次 close 会被 Tauri 当重入吞掉/互锁，窗口永远活着（用户报「无法关闭窗口」）。
 * 关窗必须延到下一拍，由 JS 窗主人 getCurrentWindow().close() 发起；allow 通行证已置真。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const readSrc = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf8');

describe('关窗派发：不在 CloseRequested 回调里重入 IPC close', () => {
  it('requestWindowClose 延到下一拍走 getCurrentWindow().close()，⛔ 再 invoke Rust close', () => {
    const shell = readSrc('src/app/IdeShell.tsx');
    const start = shell.indexOf('const requestWindowClose = useCallback');
    const end = shell.indexOf('// Alt+F4 / 系统关窗', start);
    expect(start, 'requestWindowClose 在册').toBeGreaterThan(-1);
    expect(end, '关窗块边界在册').toBeGreaterThan(start);
    const block = shell.slice(start, end);
    expect(block).toContain('window.setTimeout(() => {');
    expect(block).toContain('getCurrentWindow().close()');
    expect(block, '⛔ 重入 IPC close（Tauri 会吞第二次 close）')
      .not.toContain("desktopInvoke('vvh_window_control', { op: 'close' })");
  });

  it('onCloseRequested 放行臂仍在：allow 一次性通行证 + preventDefault 后落同一颗守卫', () => {
    const shell = readSrc('src/app/IdeShell.tsx');
    expect(shell).toContain('if (allowWindowCloseRef.current) { allowWindowCloseRef.current = false; return; }');
    expect(shell).toContain('event.preventDefault();');
    expect(shell).toContain('void requestWindowClose();');
  });
});
