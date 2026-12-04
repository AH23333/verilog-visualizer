import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667qa：装载期定档同步文档语言', () => {
  it('initLocale 写入 html lang，避免英文界面仍声明中文', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/i18n/index.ts'), 'utf8');
    expect(s).toContain("document.documentElement.setAttribute('lang', current);");
    expect(s.indexOf("setAttribute('lang', current)")).toBeGreaterThan(s.indexOf('export function initLocale'));
  });
});
