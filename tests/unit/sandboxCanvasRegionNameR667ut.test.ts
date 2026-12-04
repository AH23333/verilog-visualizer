import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EN } from '../../src/i18n/en';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ut：沙盒画布区域说出当前文档名', () => {
  it('region 名优先取文档名、其次活动文件名，两空才退回「画布」', () => {
    const s = src();
    expect(s).toContain('const name = doc?.name || activeFile?.name;');
    expect(s).toContain("return name ? t('画布：{name}', { name }) : t('画布');");
    expect(s).toContain('aria-label={canvasRegionLabel()}');
  });

  it('英文词条带 {name}', () => {
    expect(EN['画布：{name}']).toBe('Canvas: {name}');
  });
});
