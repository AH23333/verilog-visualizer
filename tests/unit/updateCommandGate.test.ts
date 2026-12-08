/**
 * 检查更新壳判据回归：app.html 的 Tauri 垫片也装了 acquireVsCodeApi（桥 RPC 复用同一条），
 * 所以 `getVsCodeApiOrNull()` 在桌面壳里恒真；拿它判「扩展壳」会让帮助▸检查更新永远只弹
 * 「这里是扩展壳」，从不发 GitHub Releases 请求。壳判据唯一主人＝isDesktopShell()。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const shell = readFileSync(join(__dirname, '..', '..', 'src/app/IdeShell.tsx'), 'utf8');

describe('检查更新：桌面/扩展壳判据', () => {
  it('checkUpdate 走 !isDesktopShell()，⛔ 用 getVsCodeApiOrNull() 判壳', () => {
    const start = shell.indexOf('checkUpdate: async () => {');
    const end = shell.indexOf("'workbench.showSourceView'", start);
    expect(start, 'checkUpdate 在册').toBeGreaterThan(-1);
    expect(end, 'checkUpdate 块边界在册').toBeGreaterThan(start);
    const block = shell.slice(start, end);
    expect(block).toContain('if (!isDesktopShell()) {');
    expect(block, 'app.html 垫片让 acquire 探测在桌面恒真')
      .not.toContain('if (getVsCodeApiOrNull()) {');
  });
});
