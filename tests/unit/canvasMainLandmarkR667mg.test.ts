import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mg：独立画布主地标', () => {
  it('画布窗口根提供 main 地标与可访问名（嵌入档让位 region）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
    // R667ss：画布可被嵌入宿主，嵌入档不能抢整页的 main 地标——改条件：
    // 独立窗口＝role=main，嵌入＝region；两种都有可访问名，并保留一颗 sr-only h1。
    expect(s).toContain("role={embedded ? 'region' : 'main'} aria-label={t(embedded ? '电路画布工作区' : '电路画布')}");
    expect(s, '画布标题 h1 在场').toContain('<h1 className="vv-sr-only">{t(\'电路画布\')}</h1>');
  });
});
