import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

// R216／#108 半颗：跑批那一条闸的**判定**主人搬进 `tests/_gateVerdict.cjs`，判据就在这颗钉住
//（⛔ 开真浏览器——搬走判据的同时要把"搬完还认得旧语义"证出来，否则等于换了颗没人核的尺）。
const require = createRequire(import.meta.url);
const { classifyRun, lastBanner } = require('../../tests/_gateVerdict.cjs');

const cell = (n: number, s = 'PASS') => `  ${s}  [${n}] 某格 — 细节`;
const banner = (p: number, f: number, u?: number) =>
  `\n===== R68 fanin: ${p} PASS / ${f} FAIL${u === undefined ? '' : ` / ${u} UNVERIFIED`} =====\n`;

describe('R216／#108：跑批判定那份主人（SUSPECT＝两份读数打架）', () => {
  it('①两份读数一致＝照旧 GREEN（⛔ 因为加了核对就把绿档改判红）', () => {
    const lines = [cell(1), cell(2), cell(3), banner(3, 0)];
    const v = classifyRun({ lines });
    expect(v.status).toBe('GREEN');
    expect(v.pass).toBe(3);
    expect(v.suspect).toEqual([]);
  });

  it('②少报格数那一形：banner 说 12 格而逐行只数到 5 ⇒ SUSPECT（今天⛔ 判成，⛔ 读成绿）', () => {
    const lines = [cell(1), cell(2), cell(3), cell(4), cell(5), banner(12, 0)];
    const v = classifyRun({ lines });
    expect(v.status).toBe('SUSPECT');
    expect(v.suspect.join(' ')).toContain('banner PASS=12');
    expect(v.suspect.join(' ')).toContain('逐行=5');
  });

  it('③UNVERIFIED 的格数⛔ 再静默（#74 那 16 格这笔账要能被数出来）', () => {
    const lines = [cell(1), banner(1, 0, 16)];
    const v = classifyRun({ lines });
    expect(v.unver).toBe(16);
    expect(v.status).toBe('SUSPECT');
    expect(v.suspect.join(' ')).toContain('UNVERIFIED=16');
  });

  it('④逐行的 UNVERIFIED 也算（banner ⛔ 带那颗字段的老档）', () => {
    const v = classifyRun({ lines: [cell(1), '  UNVERIFIED  [2] 量不到', '  UNVERIFIED  [3] 量不到'] });
    expect(v.unver).toBe(2);
    expect(v.status).toBe('SUSPECT');
  });

  it('⑤旧语义一颗⛔ 掉：断言红＞崩／环境红＞一格没判（SUSPECT 只补在最后）', () => {
    expect(classifyRun({ lines: [cell(1), cell(2, 'FAIL'), banner(1, 1)] }).status).toBe('RED');
    expect(classifyRun({ lines: [cell(1), '  FATAL  浏览器起不来'], exitCode: 1, envHit: true }).status).toBe('ENVRED');
    expect(classifyRun({ lines: [cell(1), '  FATAL  boom'], exitCode: 1 }).status).toBe('RED');
    expect(classifyRun({ lines: [banner(0, 0, 4)] }).status).toBe('NOVERDICT');   // 一格都没判成＞打架
    expect(classifyRun({ lines: [], timedOut: true, envHit: true }).status).toBe('ENVRED');
  });

  it('⑥banner 取**最后一颗**（进度行⛔ 能当总数，名册 435"按位置取最后一颗"那一族的反向）', () => {
    const lines = [cell(1), banner(1, 0), cell(2), banner(2, 0)];
    expect(lastBanner(lines)).toEqual({ pass: 2, fail: 0, unver: null });
    expect(classifyRun({ lines }).status).toBe('GREEN');
  });

  it('⑦消费者在场：run-all 吃这份主人，⛔ 再就地手写状态优先级', () => {
    const t = readFileSync('tests/run-all.cjs', 'utf8');
    expect(t).toContain("require('./_gateVerdict.cjs')");
    expect(t).toContain('classifyRun({');
    expect(t).toContain("count('SUSPECT')");
    expect(t).not.toMatch(/^\s*let status = 'GREEN';/m);   // 那套手写优先级⛔ 回来
  });

  it('⑧格数棘轮（R223／#108 后半）：基线由真跑产生——首跑记、少跑红、多跑只提示', () => {
    const { judgeCellDelta } = require('../../tests/_gateVerdict.cjs');   // 这颗文件顶上已有 `createRequire` 的 `require`（第 7 行）
    expect(judgeCellDelta({ count: 6, baseline: null })).toEqual({ verdict: 'NEW', delta: 0 });
    expect(judgeCellDelta({ count: 6, baseline: 6 }).verdict).toBe('OK');
    expect(judgeCellDelta({ count: 4, baseline: 6 })).toEqual({ verdict: 'DROP', delta: -2 });
    expect(judgeCellDelta({ count: 9, baseline: 6 })).toEqual({ verdict: 'RISEN', delta: 3 });
    // ⛔ 自动下调：跑少了是 DROP 而⛔ "把基线改成今天这个数"（那颗是这条判据的全部意义）
    expect(judgeCellDelta({ count: 0, baseline: 6 }).verdict).toBe('DROP');
  });

  it('⑨带 [t+…ms] 秒表前缀的 PASS/FAIL 行照数（r-ai-composer-gate 真形，⛔ 读成 NOVERDICT 0/0）', () => {
    const lines = [
      '[t+    120ms]   PASS [1] 先落一子 — {"ok":true}',
      '[t+    240ms]   FAIL [2] 第二格 — boom',
      '[t+    260ms] == demo: PASS 1 / FAIL 1 ==',
    ];
    const v = classifyRun({ lines, exitCode: 0 });
    expect(v.status).toBe('RED');
    expect(v.pass).toBe(1);
    expect(v.fail).toBe(1);
  });
});

// R248／#108：名册判据三格（排入 N 格、跑到 M 格；M<N 必红，且红话点名"没判成≠通过"）。
const { rosterVerdict } = require('../../tests/_gateVerdict.cjs');   // createRequire 先例＝同文件头部
describe('rosterVerdict（R248／#108）', () => {
  it('跑齐＝ok，话里带分数', () => {
    const rv = rosterVerdict({ scheduled: 77, ran: 77 });
    expect(rv.ok).toBe(true);
    expect(rv.line).toContain('77/77');
  });
  it('少一格也欠跑（崩溃路径不许静默放行——⑤-补30 口径②）', () => {
    const rv = rosterVerdict({ scheduled: 77, ran: 76 });
    expect(rv.ok).toBe(false);
    expect(rv.missing).toBe(1);
    expect(rv.line).toContain('欠跑 1/77');
  });
  it('ran>scheduled 的怪账不报负数（钳 0，话仍判过）', () => {
    const rv = rosterVerdict({ scheduled: 3, ran: 5 });
    expect(rv.missing).toBe(0);
    expect(rv.ok).toBe(true);
  });
});
