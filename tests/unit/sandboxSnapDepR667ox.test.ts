import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ox：吸附器写进两条放置/粘贴回调的依赖', () => {
  it('放置回调与粘贴回调都声明 snapVal（恒定身份，不会引起重挂）', () => {
    expect(src).toContain('}, [spawnCell, viewportCenter, snapVal]);');
    expect(src).toContain('}, [spawnCell, snapVal]);');
  });
});
