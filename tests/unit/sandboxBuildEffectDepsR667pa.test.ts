import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667pa：建树 effect 的依赖边界写清', () => {
  it('依赖表前置解释与定向豁免，重跑点只留离散事件', () => {
    const i = src.indexOf('  }, [engineReady, activeFile?.id, spawnCell, resetNonce,');
    expect(i).toBeGreaterThan(-1);
    const before = src.slice(i - 420, i);
    expect(before).toContain('eslint-disable-next-line react-hooks/exhaustive-deps');
    expect(before).toContain('undo/选择/缩放当场清空');
    expect(before).toContain('activeFile?.id / resetNonce 显式表达');
  });
});
