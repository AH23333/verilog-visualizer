/** 105-1：IO 面板节标题不再由调用点传裸英文，中文界面不再恒显示 INPUTS / OUTPUTS。
 *  @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('105-1 IO 面板节标题 i18n', () => {
  it('IOPanel 自己持 t() 标题，调用点不再传标题 props', () => {
    const panel = read('src/components/IOPanel.tsx');
    expect(panel).toContain("const inputsTitle = t('输入');");
    expect(panel).toContain("const outputsTitle = t('输出');");
    expect(panel, '⛔ 字面量缺省回潮').not.toContain("inputsTitle = 'Inputs'");
    for (const p of ['src/components/InputPanel.tsx', 'src/components/SandboxCanvas.tsx']) {
      const src = read(p);
      expect(src, `${p} ⛔ 再传裸标题`).not.toContain('inputsTitle=');
      expect(src, `${p} ⛔ 再传裸标题`).not.toContain('outputsTitle=');
    }
  });
});
