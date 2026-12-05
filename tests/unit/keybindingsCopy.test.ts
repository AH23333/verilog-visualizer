/**
 * UI 拉齐批 B30 闸：快捷键页复制命令 ID——
 *  ① 行内钮钉（锚／hover 显／copyText 同源〔ExplorerOps ⛔ 第二份 clipboard 写法〕）；
 *  ② 失败脸钉（写板失败 error notice 照实说——⛔ 装成功）＋i18n 键＋样式锚（⛔ 重复键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

describe('B30 ①：行内钮钉', () => {
  it('锚＋copyText 同源＋行 hover 显', () => {
    const view = readFile('src/app/KeybindingsView.tsx');
    expect(view).toContain('data-workbench-keybindings-copy');
    expect(view).toContain("import { copyText } from './ExplorerOps';");
    expect(view).toContain('void copyText(r.id)');
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.ide-kb-copy');
    expect(css).toContain('.ide-kb-table tbody tr:hover .ide-kb-copy');
  });
});

describe('B30 ②：失败脸与 i18n', () => {
  it('写板失败＝error notice（⛔ 静默装成功）', () => {
    const view = readFile('src/app/KeybindingsView.tsx');
    // R667ta：失败句改走带插值的单键（errorText 归一错误，不再手工拼串）；
    // severity 仍是 error，⛔ 静默。
    expect(view).toContain("showNotice(t('没能写进剪贴板：{msg}', { msg: errorText(e) }), { severity: 'error' })");
  });
  it('i18n 键在册＋「没能写进剪贴板：」**全表恰一颗**（B5a 已登记——⛔ 重复键）', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'复制命令 ID（{id}）':");
    const hits = en.match(/'没能写进剪贴板：\{msg\}':/g) ?? [];
    expect(hits.length, '重复键闸（B5a 那颗在册——本块复用不新加）').toBe(1);
    expect(en, '旧拼接键⛔ 回潮').not.toContain("'没能写进剪贴板：':");
  });
});

describe('R898：复制命令 ID 钮 24px 点击地板', () => {
  it('锁 24×24、图标居中，⛔ 再靠 1px 3px 垫撑出 22×24', () => {
    const css = readFile('src/app/ide.css');
    const block = css.match(/\.ide-kb-copy \{[^}]*\}/s)?.[0] ?? '';
    expect(block).toContain('justify-content: center;');
    expect(block).toContain('min-width: 24px;');
    expect(block).toContain('min-height: 24px;');
    expect(block).toContain('padding: 0;');
    expect(block).not.toContain('padding: 1px 3px;');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
