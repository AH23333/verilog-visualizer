import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mh：首页主地标', () => {
  it('首页根提供 main 地标与可访问名', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
    expect(s).toContain('className="home" role="main" aria-label={t(\'首页\')}');
  });
});
