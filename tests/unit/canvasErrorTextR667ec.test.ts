import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const src = readFileSync(join(REPO, 'src/components/Canvas.tsx'), 'utf8');
const en = readFileSync(join(REPO, 'src/i18n/en.ts'), 'utf8');

/** R667ec（c155）：画布两条硬编码英文报错收成中文句式。 */
describe('R667ec 画布错误句收口', () => {
  it('仿真控制/渲染失败都过 t() + errorText', () => {
    expect(src).toContain("onError(t('仿真控制失败：{msg}', { msg: errorText(err) }));");
    expect(src).toContain("onError(t('电路渲染失败：{msg}', { msg: errorText(err) }));");
    expect(src).not.toContain('Sim control failed:');
    expect(src).not.toContain("'Failed to render circuit'");
  });
  it('两颗英文键在册', () => {
    expect(en).toContain("'仿真控制失败：{msg}'");
    expect(en).toContain("'电路渲染失败：{msg}'");
  });
});
