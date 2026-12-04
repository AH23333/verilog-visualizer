import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pm：跳到主内容落点', () => {
  it('跳转锚点挂在带「编辑器」可访问名的 main 上，而不是无名内层 div', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    expect(s).toContain('data-workbench-editor ref={editorDropRef} role="main" aria-label={t(\'编辑器\')} id="vv-main-content" tabIndex={-1}');
    expect(s).not.toContain('<div className="ide-editor-main" id="vv-main-content"');
  });
});
