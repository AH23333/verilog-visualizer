/**
 * R936：R935 在 ≤360 档把「‹ 首页」文字隐藏后，链接可见文本只剩「‹」，
 * 可访问名退化成箭头（title 不是内容非空时的名字来源）。修：链接常挂全名 aria-label。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const home = readFileSync(resolve(process.cwd(), 'src/components/HomeLink.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R936：窄档首页角标仍有全名可访问名', () => {
  it('链接常挂 aria-label', () => {
    expect(home).toContain('aria-label={t(\'回到启动首页（工程文档列表）\')}');
    expect(home).toContain('title={t(\'回到启动首页（工程文档列表）\')}');
  });
});
