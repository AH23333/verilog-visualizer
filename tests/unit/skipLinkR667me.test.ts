import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667me：跳到主内容', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('壳层第一颗可聚焦元素是跳转链接，目标编辑区可接收焦点', () => {
    const s = read('src/app/IdeShell.tsx');
    expect(s).toContain('className="ide-skip-link"');
    expect(s).toContain('href="#vv-main-content"');
    // R667sa：编辑区落点后来补了 role=main/aria-label 并把 ref 改名为 editorDropRef，
    // 属性顺序也变了——旧钉按整串咬死必红。改按三颗语义分钉（落点 id／可聚焦／ref 仍在）。
    expect(s).toContain('id="vv-main-content"');
    expect(s).toContain('role="main" aria-label={t(\'编辑器\')}');
    expect(s).toContain('ref={editorDropRef}');
    expect(s).toMatch(/id="vv-main-content"[^>]*tabIndex=\{-1\}|tabIndex=\{-1\}[^>]*id="vv-main-content"/);
    expect(read('src/index.css')).toContain('.ide-skip-link:focus-visible');
    expect(read('src/i18n/en.ts')).toContain("'跳到主内容': 'Skip to main content'");
  });
});
