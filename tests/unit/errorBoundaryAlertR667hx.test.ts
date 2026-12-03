import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ErrorBoundary.tsx'), 'utf8');

describe('R667hx：崩窗兜底对屏读报警', () => {
  it('整屏错误容器 role=alert', () => {
    expect(src()).toContain('role="alert"');
  });
});
