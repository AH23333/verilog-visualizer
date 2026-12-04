import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string =>
  readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8');

describe('R667vh：画布导出菜单的 Esc 接入台账', () => {
  it('开菜单报到、关菜单销账', () => {
    const s = src();
    expect(s).toContain('const exportEscId = useId();');
    expect(s).toContain('claimEsc(exportEscId);');
    expect(s).toContain('releaseEsc(exportEscId);');
    expect(s).toContain('}, [exportOpen, exportEscId]);');
  });

  it('不在最顶时不关菜单也不抢焦点', () => {
    const s = src();
    const guard = s.indexOf("if (e.key !== 'Escape' || !escBelongsTo(exportEscId)) return;");
    const close = s.indexOf('setExportOpen(false);', s.indexOf('const onKey'));
    expect(guard).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(guard);
  });
});
