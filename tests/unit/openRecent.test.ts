/**
 * UI 拉齐批 B45 闸：「打开最近的工程…」——
 *  ① 纯逻辑（plainPath verbatim 剥离／baseNameOf 两界分隔／recentPickItems 组装形）；
 *  ② 名册钉（project.openRecent 在册＋「文件」菜单 order 25＋⛔ 键位）；
 *  ③ 接线钉（ctx 臂＝vvh_recent_projects 直读⛔ 编历史／快选→openProjectWindow 同一颗／reportOpenWindow 上屏／
 *     Home 同源收编⛔ 两份 basename/plainPath）＋en 键。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainPath, baseNameOf, recentPickItems } from '../../src/app/openRecent';
import { getCommand } from '../../src/app/commands/registry';
import { ensureCommandsRegistered } from '../../src/app/commands';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

ensureCommandsRegistered();

describe('B45 ①：纯逻辑', () => {
  it('plainPath 剥 verbatim（两形态＋普通路径原样）', () => {
    expect(plainPath('\\\\?\\C:\\a\\b')).toBe('C:\\a\\b');
    expect(plainPath('C:\\a\\b')).toBe('C:\\a\\b');
    expect(plainPath('/home/u/proj')).toBe('/home/u/proj');
  });
  it('baseNameOf 两界分隔（/ 与 \\ 都认；全分隔＝原文回⛔ 编空名）', () => {
    expect(baseNameOf('C:\\a\\b')).toBe('b');
    expect(baseNameOf('/home/u/proj')).toBe('proj');
    expect(baseNameOf('C:/a/b')).toBe('b');
    expect(baseNameOf('\\\\')).toBe('\\\\');
  });
  it('recentPickItems：label＝剥后目录名／description＝剥后整串／id＝原串', () => {
    expect(recentPickItems(['\\\\?\\D:\\work\\uart', '/home/u/fifo'])).toEqual([
      { id: '\\\\?\\D:\\work\\uart', label: 'uart', description: 'D:\\work\\uart' },
      { id: '/home/u/fifo', label: 'fifo', description: '/home/u/fifo' },
    ]);
    expect(recentPickItems([])).toEqual([]);
  });
});

describe('B45 ②：名册钉', () => {
  it('project.openRecent 在册＋「文件」菜单 order 25＋⛔ 键位', () => {
    const d = getCommand('project.openRecent');
    expect(d).toBeTruthy();
    expect(d!.menu).toEqual({ group: 'file', order: 25 });
    expect(d!.keybinding).toBeUndefined();
  });
});

describe('B45 ③：接线钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('ctx 臂＝宿主直读（⛔ 编历史）＋空账照实说＋openProjectWindow/reportOpenWindow 各一颗', () => {
    expect(shell).toContain("desktopInvoke<string[]>('vvh_recent_projects')");
    expect(shell).toContain("showNotice(t('没有最近打开的工程。'), { severity: 'info' });");
    expect(shell).toContain('items: recentPickItems(recent),');
    expect(shell).toContain('const r = await openProjectWindow(plainPath(sel.id));');
    expect(shell).toContain('reportOpenWindow(r);');
  });
  it('Home 同源收编（⛔ 两份 basename/plainPath 各写一遍）', () => {
    const home = readFile('src/app/Home.tsx');
    expect(home).toContain("import { plainPath, baseNameOf as baseName } from './openRecent';");
    expect(home).not.toContain("const plainPath = (p: string)");
    expect(home).not.toContain('const baseName = (p: string)');
  });
  it('en 键在场', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'打开最近的工程…': 'Open Recent Project…',");
    expect(en).toContain("'选择要打开的工程目录':");
    expect(en).toContain("'没有最近打开的工程。': 'No recently opened projects.',");
  });
});
