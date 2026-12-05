/**
 * R862：沙盒文件级「绑定...」对话框 minWidth 520 / maxWidth 680（content-box），
 * 400 档实测 x=-60 w520 r460，右侧出屏 60px；行内的「已绑定」徽标也被挤到 x398。
 * 现在 border-box＋视口上限，绑定行允许换行。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R862：SandboxFileBindingDialog 窄档视口上限', () => {
  it('面板 border-box，min/max 吃视口上限', () => {
    const src = read('src/components/SandboxFileBindingDialog.tsx');
    expect(src).toContain("boxSizing: 'border-box'");
    expect(src).toContain("minWidth: 'min(520px, calc(100vw - 16px))'");
    expect(src).toContain("maxWidth: 'min(680px, calc(100vw - 16px))'");
  });

  it('绑定行允许换行，窄档徽标不再被挤出行', () => {
    const src = read('src/components/SandboxFileBindingDialog.tsx');
    expect(src).toContain("flexWrap: 'wrap'");
    expect(src).toContain('rowGap: 4');
  });
});
