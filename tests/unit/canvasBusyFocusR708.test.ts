import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R708：画布重编译/单步状态变化不夺焦', () => {
  const app = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
  const toolbar = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8');

  it('重编译钮改 aria-disabled，编译期点击短路', () => {
    expect(app).toContain('data-testid="source-recompile" aria-disabled={compiling || undefined}');
    expect(app).toContain('if (!compiling) void runSelfCompile();');
    expect(app).not.toContain('data-testid="source-recompile" disabled={compiling}');
  });

  it('单步钮改 aria-disabled，运行期点击短路', () => {
    expect(toolbar).toContain('if (simPaused) onStepOnce();');
    expect(toolbar).toContain('aria-disabled={!simPaused || undefined}');
    expect(toolbar).not.toContain('disabled={!simPaused}');
  });
});
