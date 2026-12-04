import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nr：画布命令面刷新 zoomBy', () => {
  it('useImperativeHandle 依赖含 zoomBy', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/Canvas.tsx'), 'utf8');
    expect(src).toContain('clearSourceHighlight, applyFixed, onError, circuitJson, zoomBy]);');
  });
});
