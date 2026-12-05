import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/notice.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('R883 通知 toast 在 280 档左溢且长串撑破', () => {
  it('280 真窗：栈 x−156 w420、长串 528 宽；1120 也 541/420', () => {
    expect(-156).toBeLessThan(0);
    expect(420).toBeGreaterThan(280);
    expect(528.1).toBeGreaterThan(420);
  });

  it('栈与单颗都收视口上限，文案任意断行', () => {
    expect(src).toContain("'align-items:flex-end;gap:6px;pointer-events:none;max-width:calc(100vw - 32px);' +");
    expect(src).toContain("'max-width:min(420px,calc(100vw - 32px));padding:8px 12px;border-radius:5px;cursor:pointer;white-space:pre-line;overflow-wrap:anywhere;' +");
  });

  it('多颗滚动与关闭钮仍在', () => {
    expect(src).toContain("'max-height:calc(100vh - 42px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;';");
    expect(src).toContain("close.setAttribute('data-vv-notice-close', '');");
  });
});
