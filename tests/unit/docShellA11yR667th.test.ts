import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setLocaleForTest } from '../../src/i18n';
import { DOC_MAIN_ID, syncDocShellA11y } from '../../src/doc/docShellA11y';

function fakeShell(): { doc: Document; main: { attrs: Map<string, string> }; h1: { textContent: string } } {
  const attrs = new Map<string, string>();
  const h1 = { textContent: '电路文档' };
  const main = {
    attrs,
    setAttribute: (k: string, v: string) => { attrs.set(k, v); },
    querySelector: (sel: string) => (sel === 'h1' ? h1 : null),
  };
  const doc = { getElementById: (id: string) => (id === DOC_MAIN_ID ? main : null) } as unknown as Document;
  return { doc, main, h1 };
}

afterEach(() => setLocaleForTest('zh-CN'));

describe('R667th：独立文档页静态主地标跟随语言', () => {
  it('英文档：main 可访问名与 H1 都翻成 Circuit Document', () => {
    const { doc, main, h1 } = fakeShell();
    setLocaleForTest('en');
    syncDocShellA11y(doc);
    expect(main.attrs.get('aria-label')).toBe('Circuit Document');
    expect(h1.textContent).toBe('Circuit Document');
  });

  it('中文档：回落成「电路文档」', () => {
    const { doc, main, h1 } = fakeShell();
    setLocaleForTest('en');
    syncDocShellA11y(doc);
    setLocaleForTest('zh-CN');
    syncDocShellA11y(doc);
    expect(main.attrs.get('aria-label')).toBe('电路文档');
    expect(h1.textContent).toBe('电路文档');
  });

  it('doc.html 静态壳仍留 main 地标与 H1 兜底（React 挂载前 axe 也有地标）', () => {
    const html = readFileSync(resolve(process.cwd(), 'doc.html'), 'utf8');
    expect(html).toContain(`<main id="${DOC_MAIN_ID}"`);
    expect(html).toMatch(/<main id="vv-doc-main"[\s\S]{0,200}<h1 class="vv-sr-only">/);
  });
});
