import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667me：跳到主内容', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('壳层第一颗可聚焦元素是跳转链接，目标编辑区可接收焦点', () => {
    const s = read('src/app/IdeShell.tsx');
    expect(s).toContain('className="ide-skip-link"');
    expect(s).toContain('href="#vv-main-content"');
    expect(s).toContain('id="vv-main-content" ref={editorHostRef} tabIndex={-1}');
    expect(read('src/index.css')).toContain('.ide-skip-link:focus-visible');
    expect(read('src/i18n/en.ts')).toContain("'跳到主内容': 'Skip to main content'");
  });
});
