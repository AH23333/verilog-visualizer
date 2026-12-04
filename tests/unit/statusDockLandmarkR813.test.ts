import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R813：开发期运行环境角标有地标与名字', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('角标挂 complementary 与可读名，不再是无地标裸文本', () => {
    expect(s()).toContain("host.setAttribute('role', 'complementary')");
    expect(s()).toContain("host.setAttribute('aria-label', t('运行环境状态'))");
    expect(readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8')).toContain("'运行环境状态': 'Runtime status'");
  });
});
