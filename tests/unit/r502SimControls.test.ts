/**
 * R502-C（35§2「两套量纲／单步判据」收口；出处 34 号档 :161、47 号档 §2 挪入）闸：
 *  - 速度滑条：编译模式旧形＝0.01 步快度归一（换算出任意整数 ms）、沙盒＝5ms 量化——
 *    同一设置两套精度，切模式行为就变（35§2 表第三行）。修法＝量纲进 simClock 共享表
 *    （5–200ms／5ms 量化／右滑更快＝翻转域 FLIP−ms），两条工具栏同投影，⛔ 各写一遍。
 *  - 单步判据：编译 `disabled={!simPaused}`＋title 硬编码英文，沙盒永不禁＋t('单步执行')
 *    ——同一操作两套能力判据＋一套绕过 i18n（35§2 表第一行）。修法＝两册同判据
 *    （运行中禁＝「先暂停才能单步」）＋title 两态同键进 t()。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIM_SPEED_MIN_MS, SIM_SPEED_MAX_MS, SIM_SPEED_STEP_MS, SIM_SPEED_FLIP_MS, SIM_SPEED_DEFAULT_MS,
} from '../../src/lib/simClock';

const REPO = join(__dirname, '../..');
const readFile = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');

describe('R502-C ①：simClock 共享量纲表（单源）', () => {
  it('真值：5–200ms／5ms 量化／翻转域 205＝MIN+MAX／默认 10ms（两模式同值）', () => {
    expect(SIM_SPEED_MIN_MS).toBe(5);
    expect(SIM_SPEED_MAX_MS).toBe(200);
    expect(SIM_SPEED_STEP_MS).toBe(5);
    expect(SIM_SPEED_FLIP_MS).toBe(SIM_SPEED_MIN_MS + SIM_SPEED_MAX_MS);
    expect(SIM_SPEED_FLIP_MS).toBe(205);
    expect(SIM_SPEED_DEFAULT_MS).toBe(10);
  });
  it('翻转域闭合：档上每个 5ms 档位翻转后仍在滑条域内，且逆翻转还原（右滑更快无损）', () => {
    for (let ms = SIM_SPEED_MIN_MS; ms <= SIM_SPEED_MAX_MS; ms += SIM_SPEED_STEP_MS) {
      const flipped = SIM_SPEED_FLIP_MS - ms;
      expect(flipped).toBeGreaterThanOrEqual(SIM_SPEED_MIN_MS);
      expect(flipped).toBeLessThanOrEqual(SIM_SPEED_MAX_MS);
      expect(SIM_SPEED_FLIP_MS - flipped).toBe(ms);
    }
  });
});

describe('R502-C ②：编译模式滑条与单步钮同投影（旧形 0.01 快度归一＝两套精度的那一侧）', () => {
  const ct = readFile('src/canvas/CanvasToolbar.tsx');
  it('滑条吃共享表：min/step/value/onChange 全走 SIM_SPEED_*（翻转域右滑更快）', () => {
    expect(ct).toContain('SIM_SPEED_MIN_MS');
    expect(ct).toContain('SIM_SPEED_STEP_MS');
    expect(ct).toContain('SIM_SPEED_FLIP_MS');
    expect(ct).toContain('SIM_SPEED_FLIP_MS - speedMs');
    expect(ct).toContain('onSpeedChange(SIM_SPEED_FLIP_MS - Number(e.target.value))');
  });
  it('旧形退役：0.01 快度归一与本地 MIN/MAX 常量 ⛔ 再在场', () => {
    expect(ct, '快度归一旧形还在＝同一设置两套精度没修').not.toContain('step={0.01}');
    expect(ct).not.toContain('const MIN_SPEED_MS');
    expect(ct).not.toContain('const MAX_SPEED_MS');
  });
  it('单步 title 过 t()：两态键在册，硬编码英文退役（35§2「一套绕过 i18n」）', () => {
    expect(ct, '硬编码英文 title 还在').not.toContain("Step one delta-cycle");
    expect(ct).toContain("t('单步执行一个增量周期（F7）')");
    expect(ct).toContain("t('先暂停才能单步')");
  });
});

describe('R502-C ③：沙盒滑条与单步钮同投影（旧形永不禁＝两套判据的那一侧）', () => {
  const st = readFile('src/components/SandboxToolbar.tsx');
  it('滑条吃共享表：min/max/step/205 魔数全收进 SIM_SPEED_*', () => {
    expect(st).toContain('SIM_SPEED_MIN_MS');
    expect(st).toContain('SIM_SPEED_MAX_MS');
    expect(st).toContain('SIM_SPEED_STEP_MS');
    expect(st).toContain('SIM_SPEED_FLIP_MS - settings.simSpeedMs');
    expect(st, '205 魔数还在＝共享表没吃干净').not.toContain('205 - ');
  });
  it('单步判据与编译同款：运行中禁（aria-disabled）＋两态 title 同键', () => {
    expect(st).toContain('aria-disabled={running || undefined}');
    expect(st).toContain('if (!running) handleStep();');
    expect(st).not.toContain('disabled={running}');
    expect(st).toContain("t('先暂停才能单步')");
    expect(st).toContain("t('单步执行一个增量周期（F7）')");
    expect(st, '旧 title 键退役（换两态键后单键成孤儿）').not.toContain("t('单步执行')");
  });
});

describe('R667dv：沙盒工具条可读名与开关态', () => {
  const st = readFile('src/components/SandboxToolbar.tsx');
  it('纯图标钮有 aria-label（复位/撤销/重做/旋转/取消保存）', () => {
    for (const label of ['复位仿真', '撤销', '重做', '旋转 90°', '取消保存自定义门']) {
      expect(st, `${label} 可读名缺失`).toContain(`aria-label={t('${label}')}`);
    }
  });
  it('波形/输入输出是开关钮，速度滑条读毫秒', () => {
    expect(st).toContain('aria-pressed={waveOpen}');
    expect(st).toContain('aria-pressed={ioOpen}');
    expect(st).toContain('aria-valuetext={`${settings.simSpeedMs} ms`}');
  });
});

describe('R502-C ④：默认值单源（CanvasApp 与 settingsStore 同吃一张表）', () => {
  it('CanvasApp DEFAULT_SPEED_MS ← simClock（旧形本地字面量 10）', () => {
    const ca = readFile('src/canvas/CanvasApp.tsx');
    expect(ca).toContain('DEFAULT_SPEED_MS = SIM_SPEED_DEFAULT_MS');
    expect(ca).not.toContain('const DEFAULT_SPEED_MS = 10');
  });
  it('settingsStore 默认 simSpeedMs ← simClock（两模式默认同值 10ms）', () => {
    const ss = readFile('src/store/settingsStore.ts');
    expect(ss).toContain('simSpeedMs: SIM_SPEED_DEFAULT_MS');
  });
});

describe('R502-C ⑤：i18n 两态键进表、单键孤儿摘除', () => {
  const en = readFile('src/i18n/en.ts');
  it('两新键在册（缺译＝英文宿主读中文原文）', () => {
    expect(en).toContain("'单步执行一个增量周期（F7）'");
    expect(en).toContain("'先暂停才能单步'");
  });
  it('「单步执行」单键摘除（换两态键后无使用点＝i18n 完备性闸的孤儿）', () => {
    expect(en).not.toContain("'单步执行':");
  });
});
