import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/Canvas.tsx'), 'utf8');
const en = () => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

describe('R667tv：电路画布的可访问名', () => {
  it('容器成组并报器件/连线数（不再是裸 div）', () => {
    const s = src();
    expect(s).toContain('role="group"');
    expect(s).toContain('aria-label={canvasSummary}');
    expect(s).toContain('data-circuit-canvas');
    expect(s).toContain("Object.keys(root.devices).length");
    expect(s).toContain("Object.keys(root.connectors).length");
  });

  it('中英词条齐', () => {
    expect(src()).toContain("t('电路画布：{devices} 个器件，{wires} 条连线'");
    expect(en()).toContain("'电路画布：{devices} 个器件，{wires} 条连线'");
  });
});
