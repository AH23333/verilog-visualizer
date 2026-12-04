import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667of：崩溃兜底页的活区不含重载/重试钮', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/ErrorBoundary.tsx'), 'utf8');

  it('role=alert 收在文案块上，两颗按钮在其外', () => {
    const alert = src.indexOf('role="alert"');
    const h2 = src.indexOf('应用遇到了意外错误');
    const reload = src.indexOf('重新加载窗口');
    expect(alert).toBeGreaterThan(-1);
    expect(alert).toBeLessThan(h2);
    expect(reload).toBeGreaterThan(h2);
    expect(src.slice(0, alert)).not.toContain('role="alert"');
    expect(src.slice(h2, reload)).toContain('</div>');
  });
});
