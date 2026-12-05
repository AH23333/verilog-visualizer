/**
 * R1003：存储器端口弹窗 ≤480 宽时 rd0 行折成五行，删除钮排在行底，
 * 280×360 首屏落在清单外（y324 > 清单底 293），320 档也只露 7px。
 * 修：删除钮钉到行右上，时钟下拉限宽让出右上角。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R1003 存储器端口删除钮首屏可达', () => {
  it('时钟下拉挂 data-memports-clock，供窄档限宽', () => {
    expect(src).toContain('data-memports-clock={clock ? port : undefined}');
    expect(src).toContain("t('时钟'), `rd${i}`, true");
    expect(src).toContain("t('时钟'), `wr${i}`, true");
  });

  it('窄档删除钮绝对定位到行右上、行右留 54px', () => {
    expect(css).toContain('@media (max-width: 480px)');
    expect(css).toContain('[data-memports-rd], [data-memports-wr] { position: relative; padding-right: 54px !important; }');
    expect(css).toContain('[data-memports-del-rd], [data-memports-del-wr] { position: absolute; top: 4px; right: 4px; }');
    expect(css).toContain('[data-memports-clock] select { max-width: 132px; }');
  });
});
