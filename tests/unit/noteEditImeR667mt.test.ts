import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mt：画布便签编辑让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('组合态先停冒泡再返回，不提交半截便签', () => {
    const i = src.indexOf('data-note-edit');
    const handler = src.slice(i, src.indexOf('onBlur={commitNote}', i));
    expect(handler).toContain('if (imeComposing(e.nativeEvent)) { e.stopPropagation(); return; }');
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf("e.key === 'Escape'"));
  });
});
