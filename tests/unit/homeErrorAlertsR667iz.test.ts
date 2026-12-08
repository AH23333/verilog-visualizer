import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');

describe('R667iz：欢迎页四条失败回执报警', () => {
  it('新建/初始化/打开文件夹/示例加载失败均 role=alert', () => {
    const s = src();
    // 四条回执统一走 IdeError（role=alert 在 IdeError.tsx 一颗主人），锚名仍逐颗在册。
    expect((s.match(/<IdeError/g) ?? []).length).toBeGreaterThanOrEqual(4);
    for (const anchor of ['data-home-new-doc-note', 'data-home-init-note', 'data-home-reveal-note', 'data-home-examples-note']) {
      expect(s).toContain(anchor);
    }
  });
});
