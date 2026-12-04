import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nq：渲染引擎加载失败回调不读旧闭包', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/Canvas.tsx'), 'utf8');

  it('onError 走 ref 最新值', () => {
    expect(src).toContain('const onErrorRef = useRef(onError);');
    expect(src).toContain('onErrorRef.current = onError;');
    expect(src).toContain('onErrorRef.current?.(t(\'渲染引擎加载失败');
  });
});
