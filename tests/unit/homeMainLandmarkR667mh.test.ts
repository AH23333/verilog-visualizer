import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mh：首页主地标', () => {
  it('首页根提供命名地标（R667ph 改 region：首页嵌在编辑器 main 内，不能再嵌套 main）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
    expect(s).toContain('className="home" role="region" aria-label={t(\'首页\')}');
  });
});
