/**
 * UI 拉齐批 B37 闸：全部保存——
 *  ① 批量算子 saveAllDirty（串行逐颗／失败中止＋如实报／全成计数）；
 *  ② 名册钉（workbench.saveAll 在册＋「文件」菜单位＋⛔ 键位〔Ctrl+K S 是 chord〕）；
 *  ③ 接线钉（ctx 臂＝isDirtyPanel 过滤＋closeGuard 同一颗保存臂／en 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveAllDirty, savePanelViaCtrlS } from '../../src/app/closeGuard';
import { getCommand } from '../../src/app/commands/registry';
import { ensureCommandsRegistered } from '../../src/app/commands';
import type { IDockviewPanel } from 'dockview-react';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

/** 假格（标题投影——isDirtyPanel 读 ● 前缀那颗）。 */
const fakePanel = (id: string, title: string): IDockviewPanel =>
  ({ id, api: { title } }) as unknown as IDockviewPanel;

ensureCommandsRegistered();

describe('B37 ①：saveAllDirty 批量算子', () => {
  it('全成＝逐颗过保存臂（顺序在案）＋saved 计数', async () => {
    const order: string[] = [];
    const r = await saveAllDirty([fakePanel('a', '● a.v'), fakePanel('b', '● b.v')], async (p) => {
      order.push(p.id);
      return true;
    });
    expect(order).toEqual(['a', 'b']);                 // 串行（合成 Ctrl+S 认活动格，并发＝焦点互抢）
    expect(r).toEqual({ saved: 2 });
  });
  it('一颗失败＝中止（后颗没轮到）＋failed 交 id', async () => {
    const order: string[] = [];
    const r = await saveAllDirty([fakePanel('a', '● a.v'), fakePanel('b', '● b.v'), fakePanel('c', '● c.v')], async (p) => {
      order.push(p.id);
      return p.id !== 'b';
    });
    expect(order).toEqual(['a', 'b']);                 // c 没轮到（VS Code 同款失败即停）
    expect(r.saved).toBe(1);
    expect(r.failed).toBe('b');
  });
  it('空清单＝零动作全成（壳侧零脏静默 no-op 的料）', async () => {
    expect(await saveAllDirty([])).toEqual({ saved: 0 });
  });
});

describe('B37 ②：名册钉', () => {
  it('workbench.saveAll 在册＋「文件」菜单位 order 30＋⛔ 键位（chord 不支持诚实不挂）', () => {
    const d = getCommand('workbench.saveAll');
    expect(d).toBeTruthy();
    expect(d!.menu).toEqual({ group: 'file', order: 30 });
    expect(d!.keybinding).toBeUndefined();
  });
});

describe('B37 ③：接线钉', () => {
  it('ctx 臂＝isDirtyPanel 过滤＋closeGuard 同一颗保存臂（⛔ 第二套保存链）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('saveAllDirty(api.panels.filter(isDirtyPanel))');
    expect(shell).toContain("saveAllDirty } from './closeGuard'");
    const guard = readFile('src/app/closeGuard.ts');
    expect(guard).toContain('export async function savePanelViaCtrlS');
    expect(guard).toContain('saveOne: (panel: IDockviewPanel) => Promise<boolean> = savePanelViaCtrlS');
    expect(typeof savePanelViaCtrlS).toBe('function');
  });
  it('en 键在场', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'全部保存': 'Save All',");
    expect(en).toContain("'没能保存「{name}」——其余的没动。':");
  });
});
