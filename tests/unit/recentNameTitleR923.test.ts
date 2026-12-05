/**
 * R923：首页「最近工程」名字 span 单行省略（280 档宽 208/scrollWidth 853），
 * 名字没有 title，父行也没有——悬停读不到完整工程名；只有下一行路径有 title。
 * 修：名字 span 挂 title={baseName(r)}。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const home = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R923：最近工程名截断补全', () => {
  it('名字 span 挂完整工程名 title', () => {
    expect(home).toContain('<span className="recent-name" title={baseName(r)}>{baseName(r)}</span>');
  });
});
