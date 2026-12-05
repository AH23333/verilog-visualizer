/**
 * R589（D）钉：检查点坞「框外还有几颗」必须说得出。
 * 真窗立案（1920×1152，`.tmpbuild/r589-base.log` cp-read-1/2）：名册盒 `maxHeight:360 + overflow:auto`，
 * 而钮排实测 y=716/848/981/1113（行距 132px）⇒ 360px 只装得下 2.7 行，第 3 颗起在框外且**零提示**。
 * 半边纯函数真跑（用当日真读数当夹具）＋半边接线锚（⛔ 轮询，滚动与颗数变化才重算）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { rowsBelowFold, foldHintCount } from '../../src/app/checkpointFold';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R589（D）：框外颗数（rowsBelowFold / foldHintCount 真跑）', () => {
  it('当日真读数：盒下缘 1000、四行下缘 742/874/1007/1139 ⇒ 框外 2 颗', () => {
    expect(rowsBelowFold([742, 874, 1007, 1139], 1000)).toBe(2);
  });

  it('全在框内＝0（⛔ 没话找话说「还能滚」）', () => {
    expect(rowsBelowFold([742, 874], 1000)).toBe(0);
    expect(rowsBelowFold([], 1000)).toBe(0);
  });

  it('恰好压线（容差 2px 内）不算框外——⛔ 亚像素误差就冒提示', () => {
    expect(rowsBelowFold([1001], 1000)).toBe(0);
    expect(rowsBelowFold([1003], 1000)).toBe(1);
  });

  it('量不到（NaN／缺席）⛔ 计入', () => {
    expect(rowsBelowFold([NaN, 1139, Infinity], 1000)).toBe(1);
  });

  it('名册没到场或空册 ⇒ ⛔ 报「还有几颗」（没数可报＝不编）；超界颗数按名册封顶', () => {
    expect(foldHintCount(0, 3)).toBe(0);
    expect(foldHintCount(4, 2)).toBe(2);
    expect(foldHintCount(4, 0)).toBe(0);
    expect(foldHintCount(4, 9)).toBe(4);
  });
});

describe('R589（D）：接线与预算', () => {
  const src = stripComments(read('src/app/CheckpointInbox.tsx'));

  it('盒挂上 ref 并现量每行下缘（⛔ 假设行距写死颗数）', () => {
    expect(src).toMatch(/<div ref=\{rowsRef\} data-vv-cp-rows=""/);
    expect(src).toContain("el.querySelectorAll('[data-vv-cp-row]')");
    expect(src).toContain('rowsBelowFold(');
  });

  it('重算只挂在滚动与颗数变化上（⛔ 轮询；退订要摘干净）', () => {
    expect(src).toContain("el.addEventListener('scroll', measureFold, { passive: true });");
    expect(src, '滚动监听没摘＝泄漏').toContain("el.removeEventListener('scroll', measureFold)");
    expect(src).toMatch(/\[measureFold, rows\.length\]/);
    expect(src, '⛔ 轮询量折线').not.toMatch(/setInterval[\s\S]{0,80}measureFold/);
  });

  it('可见预算 440（R610 起走 var 帽・兜底字面仍是 440＝高窗同值；框外提示那颗在场', () => {
    // R610：440 固定帽在 compact 矮坞让格子上半常驻裁区（真窗 r610-diag・rowsMaxH 现场 90px）
    // ⇒ 帽并轨 `--ai-inbox-rows-max`。旧契约的「高窗可见预算＝440」由兜底字面继承，⛔ 裸数字回退。
    expect(src, '盒高没动').toContain("maxHeight: rowsMax === null ? 'var(--ai-inbox-rows-max, 440px)' : `${rowsMax}px`");
    expect(src, '兜底 440 仍在').toContain('var(--ai-inbox-rows-max, 440px)');
    expect(src).toContain('data-vv-cp-more=""');
    expect(src).toContain("foldHintCount(rows.length, below) > 0");
    expect(src).toContain("t('下面还有 {n} 个检查点，可滚动查看。', { n: foldHintCount(rows.length, below) })");
  });

  it('提示挂 role=status（滚一下屏读跟得上，⛔ 静默变脸）', () => {
    expect(src).toMatch(/data-vv-cp-more="" role="status" aria-live="polite"/);
  });

  it('词条进表', () => {
    expect(read('src/i18n/en.ts')).toContain("'下面还有 {n} 个检查点，可滚动查看。'");
  });
});
