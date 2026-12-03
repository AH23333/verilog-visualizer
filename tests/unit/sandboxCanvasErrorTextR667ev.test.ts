import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ev：沙盒画布五处导出/落盘失败句统一走 errorText', () => {
  it('打开目录、SVG、网表三处都是 {msg} 单句', () => {
    const s = src();
    expect(s, '打开所在目录').toContain("t('打开所在目录失败：{msg}', { msg: errorText(e, 140) })");
    expect(s, 'SVG 导出').toContain("t('SVG 导出失败：{msg}', { msg: errorText(r.why, 60) })");
    expect(s, '综合网表').toContain("t('综合网表导出失败：{msg}', { msg: errorText(e, 60) })");
  });

  it('自定义门与存部件不再裸取 message', () => {
    const s = src();
    expect(s, '自定义门').toContain('err: errorText(e, 80)');
    expect(s, '存部件').toContain("t('存部件失败：{err}', { err: errorText(e) })");
    expect(s, '共享错误文本已入列').toContain("import { errorText } from '../app/errorText';");
  });

  it('CanvasApp 的打开所在目录失败同步走单句', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
    expect(s).toContain("t('打开所在目录失败：{msg}', { msg: errorText(e, 140) })");
  });
});
