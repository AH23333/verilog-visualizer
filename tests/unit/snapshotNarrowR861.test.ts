/**
 * R861：写前快照「上一版」对话框 minWidth 480 / maxWidth 720（content-box）
 * 叠在 padding 24 的遮罩里，400 档实测盒宽 528、x=-64 r464；280 档 x=-124。
 * 现在 border-box，两端按遮罩内宽（100vw - 48px）封顶。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R861：SnapshotDialog 窄档视口上限', () => {
  it('面板 border-box，min/max 吃遮罩内宽', () => {
    const src = read('src/components/SnapshotDialog.tsx');
    expect(src).toContain("padding: '20px 24px', boxSizing: 'border-box'");
    expect(src).toContain("minWidth: 'min(480px, calc(100vw - 48px))'");
    expect(src).toContain("maxWidth: 'min(720px, calc(100vw - 48px))'");
  });
});
