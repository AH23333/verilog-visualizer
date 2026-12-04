import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ma：减少动态效果偏好', () => {
  it('全局样式提供 prefers-reduced-motion 降级分支', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(s).toContain('@media (prefers-reduced-motion: reduce)');
    expect(s).toContain('animation-duration: 0.01ms !important');
    expect(s).toContain('transition-duration: 0.01ms !important');
    expect(s).toContain('scroll-behavior: auto !important');
  });
});
