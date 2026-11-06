/**
 * UI 拉齐批 B24 闸：重新加载窗口——
 *  ① 守卫算子（无脏直载不问／有脏先问／确认才载／取消不载）；
 *  ② 接线钉（命令在册⛔ 键位〔VS Code 也没给〕／ctx 臂脏格现数＋danger 确认＋location.reload）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { reloadWindowGuarded } from '../../src/app/reloadWindow';

describe('B24 ①：守卫算子', () => {
  it('无脏＝直载不调 confirm（⛔ 每次重载都问＝点麻用户）', async () => {
    let confirmed = 0;
    let reloaded = 0;
    const ok = await reloadWindowGuarded({
      dirtyCount: 0,
      confirm: async () => { confirmed += 1; return false; },
      reload: () => { reloaded += 1; },
    });
    expect(ok).toBe(true);
    expect(reloaded).toBe(1);
    expect(confirmed).toBe(0);
  });
  it('有脏＝先问；确认才载，取消不载', async () => {
    const calls: string[] = [];
    const mk = (answer: boolean) => reloadWindowGuarded({
      dirtyCount: 3,
      confirm: async (n) => { calls.push(`confirm:${n}`); return answer; },
      reload: () => { calls.push('reload'); },
    });
    expect(await mk(true)).toBe(true);
    expect(calls).toEqual(['confirm:3', 'reload']);
    calls.length = 0;
    expect(await mk(false)).toBe(false);
    expect(calls).toEqual(['confirm:3']);   // ⛔ 取消还载
  });
});

describe('B24 ②：接线钉', () => {
  it('命令在册（⛔ 键位——VS Code Developer: Reload Window 也无默认键）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.reloadWindow'");
    expect(defs).toContain('run: (ctx) => ctx.reloadWindow(),');
    const seg = defs.slice(defs.indexOf("id: 'workbench.reloadWindow'"), defs.indexOf('run: (ctx) => ctx.reloadWindow(),'));
    expect(seg).not.toContain('keybinding');
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('reloadWindow(): void;');
  });
  it('ctx 臂：脏格现数＋danger 确认＋location.reload', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('api.panels.filter(isDirtyPanel).length');
    expect(shell).toContain('danger: true,');
    expect(shell).toContain('reload: () => window.location.reload(),');
    expect(shell).toContain('reloadWindowGuarded({');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['重新加载窗口', '{n} 颗编辑器有未保存的改动——重载会丢掉它们。', '仍要重载']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
