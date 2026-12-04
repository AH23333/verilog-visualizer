import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667or：画布推送的「有没有编译任务」判据读 selfSrc', () => {
  it('message effect 依赖含 selfSrc', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
    expect(src).toContain('hasJob: () => Boolean(lastJobRef.current || selfSrc),');
    expect(src).toContain('}, [runCompileJob, doExportSvg, runCanvasPush, copyCompileToSandbox, selfSrc]);');
  });
});
