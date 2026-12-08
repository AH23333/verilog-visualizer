import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nh：首页清单读取失败可被读屏播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');

  it('源码清单与文档清单两条错误都是 alert', () => {
    const hits = src.split('data-home-list-error').slice(1);
    expect(hits.length).toBe(2);
    // 统一错误卡 IdeError 自带 role=alert；两处都要真的走那颗主人。
    expect((src.match(/<IdeError[^>]*data-home-list-error/g) ?? []).length).toBe(2);
  });
});
