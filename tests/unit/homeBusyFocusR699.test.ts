import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R699：首页忙碌按钮不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('八颗动态忙碌按钮都改 aria-disabled', () => {
    for (const needle of [
      'data-home-open-folder aria-disabled={openBusy || undefined}',
      'data-home-new-doc onClick={createDoc} aria-disabled={busy || undefined}',
      'data-home-reopen-root aria-disabled={openBusy || undefined}',
      'data-home-init onClick={initProject} aria-disabled={initBusy || undefined}',
      'data-home-reveal-dir onClick={revealProjectDir} aria-disabled={revealDirBusy || undefined}',
      'aria-disabled={exampleBusy !== null || undefined} onClick={() => void openExample(e.fileName, e.source)}',
      'data-home-recent-item aria-disabled={openBusy || undefined}',
      'className="plain" onClick={createDoc} aria-disabled={busy || undefined}',
    ]) expect(source).toContain(needle);
  });

  it('各处理器仍有在途闸，重复点击不会二次发起', () => {
    expect(source).toContain('if (openBusy) return;');
    expect(source).toContain('if (busy) return;');
    expect(source).toContain('if (initBusy) return;');
    expect(source).toContain('if (revealDirBusy) return;');
    expect(source).toContain('if (exampleBusy !== null) return;');
  });

  it('灰态覆盖 wrow/recent-row/plain', () => {
    expect(css).toContain(".vv-welcome .wrow[aria-disabled='true'],");
    expect(css).toContain(".vv-welcome .recent-row[aria-disabled='true'],");
    expect(css).toContain(".vv-welcome .plain[aria-disabled='true'] { opacity: 0.55; cursor: default; }");
  });
});
