/**
 * UI 拉齐批 B55 闸：输出日志「文件:行」链接化——
 *  ① linkifyOutput 算子（单/多链接解析＋列两形／拼接 ≡ 输入⛔ 丢字／非链族不收〔未知扩展名·
 *     空格路径·0 行·带字母行号〕／lookbehind 防前缀截断）；
 *  ② 渲染接线钉（只吃非命中段〔命中归 B23 mark——重叠让路〕／点＝requestIdeOpen 同一颗开格链
 *     〔⛔ 第二套〕／钮锚与 title 两形）；
 *  ③ 样式与 en 键。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { linkifyOutput } from '../../src/app/outputLinks';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B55 ①：linkifyOutput 算子', () => {
  it('单链接（行）＋带列两形；拼接 ≡ 输入', () => {
    const text = '编译失败：rtl/uart_tx.v:42 缺分号；另见 tb/top.sv:7:13 的例化。\n';
    const segs = linkifyOutput(text);
    expect(segs.filter((s) => s.link !== null)).toEqual([
      { text: 'rtl/uart_tx.v:42', link: { path: 'rtl/uart_tx.v', line: 42 } },
      { text: 'tb/top.sv:7:13', link: { path: 'tb/top.sv', line: 7, column: 13 } },
    ]);
    expect(segs.map((s) => s.text).join('')).toBe(text);   // ⛔ 丢字/添字
  });
  it('非链族不收（未知扩展名／0 行／带字母行号／裸词）', () => {
    for (const text of ['a.exe:42', 'x.v:0', 'x.v:abc', 'uart_tx:42']) {
      expect(linkifyOutput(text).every((s) => s.link === null), text).toBe(true);
    }
  });
  it("空格断路径＝右段自立成链（'my file.v:3' 链 'file.v:3'——词界截断照实注，⛔ 连空格吞）", () => {
    expect(linkifyOutput('my file.v:3').filter((s) => s.link !== null))
      .toEqual([{ text: 'file.v:3', link: { path: 'file.v', line: 3 } }]);
  });
  it('lookbehind 防前缀截断（foo/bar.v:3 不吃成 bar.v:3）＋多链接保序', () => {
    const segs = linkifyOutput('foo/bar.v:3 与 a.v:1 与 b.v:2');
    const links = segs.filter((s) => s.link !== null);
    expect(links[0]).toEqual({ text: 'foo/bar.v:3', link: { path: 'foo/bar.v', line: 3 } });
    expect(links.map((s) => s.link!.path)).toEqual(['foo/bar.v', 'a.v', 'b.v']);
  });
});

describe('B55 ②：渲染接线钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('只吃非命中段（命中归 mark——重叠让路）＋点＝requestIdeOpen 同一颗（⛔ 预查/第二套）', () => {
    expect(bp).toContain("import { linkifyOutput } from './outputLinks';");
    expect(bp).toContain('linkifyOutput(seg.text)');
    expect(bp).toContain("requestIdeOpen({ kind: 'src', path: lk.link!.path, line: lk.link!.line })");
    expect(bp).toContain('data-workbench-output-link');
  });
  it('title 两形（带列说破列）＋样式锚＋en 键', () => {
    expect(bp).toContain("t('打开 {path} 第 {line} 行', { path: lk.link.path, line: lk.link.line })");
    expect(bp).toContain("t('打开 {path} 第 {line} 行第 {column} 列'");
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.vv-bp-log-link {');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'打开 {path} 第 {line} 行':");
    expect(en).toContain("'打开 {path} 第 {line} 行第 {column} 列':");
  });
});
