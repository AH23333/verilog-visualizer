import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R979：表达式生成弹窗短视口不越界', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('面板有视口帽，内容区滚动、页脚常驻', () => {
    expect(source).toContain("maxHeight: 'calc(100vh - 16px)'");
    expect(source).toContain("display: 'flex', flexDirection: 'column', overflow: 'hidden'");
    expect(source).toContain("overflowY: 'auto', flex: '1 1 auto', minHeight: 0");
    expect(source).toContain("flexWrap: 'wrap', rowGap: 8");
  });

  it('页脚按钮不缩行，英文主按钮短到单行放得下', () => {
    expect(source).toContain("flexShrink: 0, whiteSpace: 'nowrap'");
    expect(en).toContain("'生成到画布': 'Generate circuit'");
  });

  it('输出名提示在窄档整行换行，不挤成竖条', () => {
    expect(source).toContain("flexWrap: 'wrap'");
    expect(source).toContain("flex: '1 1 120px', minWidth: 0");
  });
});
