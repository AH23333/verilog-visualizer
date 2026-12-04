import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667v（c44）：首页工程目录去重。
 * 桌面壳状态栏已经常驻「工程目录：…」；首页尾部再念一遍同一颗，观感重复。
 * 桌面壳隐藏首页副本；扩展 webview 没有这条状态栏，仍保留。
 */
describe('R667v 首页目录去重', () => {
  const home = read('src/app/Home.tsx');

  it('桌面壳不再渲染首页目录副本，webview 仍保留', () => {
    expect(home).toContain('{rootLine && !isDesktopShell() && <p className="d" data-home-root>{rootLine}</p>}');
    expect(home, 'data-home-root 锚仍给活闸').toContain('data-home-root');
  });

  it('状态栏那条仍是真主人', () => {
    const shell = read('src/app/IdeShell.tsx');
    // R853：前缀与目录名拆成两个节点（≤480 只收前缀，不丢全路径 title），主人仍是状态栏。
    expect(shell).toContain('className="ide-status-root"');
    expect(shell).toContain("t('工程目录：')");
    expect(shell).toContain('{status?.projectRoot');
    expect(shell).toContain('{projectRootLabel}');
  });
});
