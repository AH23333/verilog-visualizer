import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R679：替换预览闸不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

  it('预览未就绪/零命中时用 aria-disabled，不用原生 disabled', () => {
    expect(source).toContain('aria-disabled={!ready || session.replaceBusy || preview === null || preview.spots === 0 || undefined}');
    expect(source).not.toContain('disabled={!ready || session.replaceBusy || preview === null || preview.spots === 0}');
  });

  it('闸未开时点击短路，焦点留在按钮', () => {
    expect(source).toContain('if (ready && !session.replaceBusy && preview !== null && preview.spots > 0) void replaceAll();');
  });
});
