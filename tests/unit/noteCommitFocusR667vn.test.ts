import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667vn：便签提交后焦点回到画布区域', () => {
  it('Esc 与 Ctrl+S 走 commitNoteAndStay，失焦仍走 commitNote', () => {
    const s = src();
    expect(s).toContain('const commitNoteAndStay = useCallback(() => {');
    expect(s).toContain("if (e.key === 'Escape') { e.preventDefault(); commitNoteAndStay(); }");
    expect(s).toContain("e.key.toLowerCase() === 's') { e.preventDefault(); commitNoteAndStay(); }");
    expect(s).toContain('onBlur={commitNote}');
  });

  it('画布 region 可编程聚焦，提交后微任务还焦', () => {
    const s = src();
    expect(s).toContain('data-sandbox-pane-root role="region" tabIndex={-1}');
    const at = s.indexOf('const commitNoteAndStay');
    expect(s.slice(at, at + 240)).toContain('paneRootRef.current?.focus()');
  });
});
