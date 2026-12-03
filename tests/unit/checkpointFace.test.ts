/**
 * R589（A）钉：检查点触发器那张脸——「几颗／最新是哪颗／退到哪」必须报出来，且**问不到时⛔ 谎报 0**。
 * 立案读数（真窗 `.tmpbuild/r589-base.log`）：改前 `text="回滚"`、`aria-label=null`、`h=19`（同排钮高
 * 22/21/25/26 里唯一低于 21 的一颗），而坞内摆着 id 34/33…十几颗。
 * 行为半边（`checkpointFace.ts` 真跑）＋接线半边（源码锚：名册必须**事件驱动**地在场，⛔ 轮询）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkpointFace, newestCheckpoint } from '../../src/app/checkpointFace';
import type { CheckpointView } from '../../src/app/CheckpointInbox';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const cp = (id: number, userOrdinal: number): CheckpointView => ({
  id, userOrdinal, at: 1764000000000 + id, prompt: `第 ${userOrdinal} 发`,
  codeAvailable: true, why: '', sessionAlive: true,
});

describe('R589（A）：触发器报数（checkpointFace 真跑）', () => {
  it('名册没到场＝⛔ 报数，更⛔ 报 0（「没问到」与「一颗没有」是两回事）', () => {
    const f = checkpointFace(null, null, false);
    expect(f.counted).toBe(false);
    expect(f.text).toBe('回滚…');
    expect(f.text).not.toMatch(/\d/);
    expect(f.aria).toBe('正在读取检查点');
    expect(f.title).toContain('正在读取检查点…');
  });

  it('拉失败＝脸退「回滚」（点开可重试），title 说「检查点暂时读不到」，⛔ 把它当成 0 颗', () => {
    const f = checkpointFace(null, 'no-channel', false);
    expect(f.counted).toBe(false);
    expect(f.text).toBe('回滚');
    expect(f.aria).toBe('回滚');
    expect(f.title).toContain('检查点暂时读不到');
    expect(f.title).not.toMatch(/· 0/);
  });

  it('真的一颗没有＝明说「这一档还没记到检查点」（这颗才是 0）', () => {
    const f = checkpointFace([], null, false);
    expect(f.counted).toBe(true);
    expect(f.text).toBe('回滚 · 0');
    expect(f.title).toContain('这一档还没记到检查点');
  });

  it('N 颗＝脸上报颗数，title 报「最新第几号·第几条消息前」，aria 同步（屏读⛔ 只剩两个字）', () => {
    const f = checkpointFace([cp(34, 5), cp(33, 4), cp(32, 3)], null, false);
    expect(f.text).toBe('回滚 · 3');
    expect(f.counted).toBe(true);
    expect(f.aria).toContain('3');
    expect(f.title).toContain('第 34 号');
    expect(f.title).toContain('第 5 条消息前');
  });

  it('名册顺序⛔ 假设：乱序进来也认得出最新那颗（按 id 降序现认）', () => {
    const shuffled = [cp(31, 2), cp(34, 5), cp(33, 4)];
    expect(newestCheckpoint(shuffled)?.id).toBe(34);
    expect(newestCheckpoint([])).toBe(null);
    expect(checkpointFace(shuffled, null, false).title).toContain('第 34 号');
  });

  it('blocked＝title 让路给「等当前操作落定」，颗数照实（⛔ 此时报假数填空）', () => {
    const f = checkpointFace([cp(7, 1)], null, true);
    expect(f.title).toBe('回滚或分支处理中，请等当前操作落定。');
    expect(f.text).toBe('回滚 · 1');
    const g = checkpointFace(null, null, true);
    expect(g.text).toBe('回滚');
  });
});

describe('R589（A）：名册在静置期就得在场（接线锚）', () => {
  const src = stripComments(read('src/app/CheckpointDock.tsx'));

  it('挂载一次＋换档（subscribeAiThreadReset）＋一轮收尾（done/error）——三条现成事件面，⛔ 轮询', () => {
    expect(src, '缺挂载期首拉＝触发器永远拿不到名册').toMatch(/useEffect\(\(\) => \{\s*void pull\(\);/);
    expect(src, '换档没接＝切线程后报上一档的颗数（新假账）').toContain('subscribeAiThreadReset(() => { void pull(); })');
    expect(src, '轮收尾没接＝颗数少一颗').toMatch(/e\.type === 'done' \|\| e\.type === 'error'\) void pull\(\)/);
    expect(src, '⛔ 轮询名册（AIPanel:545 那句纪律）').not.toMatch(/setInterval[\s\S]{0,80}pull/);
  });

  it('两条订阅都回收（⛔ 泄漏）', () => {
    expect(src).toMatch(/return \(\) => \{ offReset\(\); offAgent\(\); \}/);
  });

  it('那颗 19px 的矮抬到同排尺＝minHeight 24＋border-box（R628 地板换代・⛔ 顺手改字号/文案）', () => {
    expect(src, '没补可点高度').toMatch(/minHeight: 24, boxSizing: 'border-box'/);
    expect(src, '字号被顺手改了').toMatch(/fontSize: 11, background: 'transparent'/);
  });

  it('脸住在纯函数档，tsx 只画（⛔ 把判词写回组件＝单测够不着）', () => {
    expect(src).toContain("import { checkpointFace } from './checkpointFace';");
    expect(src).toMatch(/const face = checkpointFace\(list, err, blocked\);/);
    expect(src).toMatch(/aria-label=\{face\.aria\}/);
    expect(src).toMatch(/title=\{face\.title\}/);
  });
});

describe('R589（A）：词条进表（i18n 双向无孤儿闸之外的正面钉）', () => {
  const en = read('src/i18n/en.ts');

  it('那四颗新句都有英文项（漏一颗＝en 壳整片中文）', () => {
    for (const k of [
      "'检查点暂时读不到——点开重试。'",
      "'这一档还没记到检查点。'",
      "'共 {n} 个 · 最新＝第 {id} 号（第 {m} 条消息前）· 点开选退到哪一颗。'",
      "'回滚（共 {n} 个检查点）'",
    ]) expect(en, `en.ts 缺词条：${k}`).toContain(k);
  });
});
