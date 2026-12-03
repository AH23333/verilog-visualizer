import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');

describe('R667iz：欢迎页四条失败回执报警', () => {
  it('新建/初始化/打开文件夹/示例加载失败均 role=alert', () => {
    const s = src();
    expect(s).toContain('data-home-new-doc-note role="alert"');
    expect(s).toContain('data-home-init-note role="alert"');
    expect(s).toContain('data-home-reveal-note role="alert"');
    expect(s).toContain('data-home-examples-note role="alert"');
  });
});
