import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO = join(__dirname, '..', '..');
const NATIVE_OK = new Set(['button', 'a', 'input', 'select', 'textarea', 'label', 'option', 'summary']);
// article 是文档容器：onClick 只做子链外链代理，真正的 Tab 停靠点是里面的 <a>；它自己不是可点控件。
const DELEGATION_OK = new Set(['article']);

function* walk(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!/node_modules|dist|\.tmpbuild/.test(p)) yield* walk(p);
    } else if (/\.tsx$/.test(e.name)) yield p;
  }
}

function attr(tag: ts.JsxOpeningElement | ts.JsxSelfClosingElement, name: string, sf: ts.SourceFile): string | null {
  for (const p of tag.attributes.properties) {
    if (!ts.isJsxAttribute(p) || p.name.getText(sf) !== name) continue;
    const i = p.initializer;
    if (!i) return '';
    if (ts.isStringLiteral(i)) return i.text;
    return i.getText(sf);
  }
  return null;
}

/** 遮罩/浮层：点它＝点空白关闭，键盘有 Esc 与关闭钮，不算交互控件。 */
function isBackdrop(tag: ts.JsxOpeningElement | ts.JsxSelfClosingElement, sf: ts.SourceFile): boolean {
  const cls = attr(tag, 'className', sf) ?? '';
  const style = attr(tag, 'style', sf) ?? '';
  return /overlay|backdrop|scrim/.test(cls)
    || /fixed inset-0/.test(cls)
    || /overlay|backdrop|scrim/i.test(style)
    || (/position:\s*'fixed'/.test(style) && /inset:\s*0/.test(style));
}

/** 只做 stopPropagation 的 onClick＝防穿透，不是交互。 */
function isStopOnly(tag: ts.JsxOpeningElement | ts.JsxSelfClosingElement, sf: ts.SourceFile): boolean {
  const h = attr(tag, 'onClick', sf) ?? '';
  return /stopPropagation\(\)/.test(h) && !/[;{}]\s*[a-zA-Z_$]/.test(h.replace(/stopPropagation\(\);?/, ''));
}

describe('R667rx 可点非按钮元素键盘可达闸', () => {
  it('带 onClick 的非原生交互元素必须有 role+tabIndex+onKeyDown，或属遮罩/装饰', () => {
    const bad: string[] = [];
    for (const file of walk(join(REPO, 'src'))) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node): void => {
        const tag = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
        if (tag) {
          const name = tag.tagName.getText(sf);
          if (attr(tag, 'onClick', sf) !== null && !NATIVE_OK.has(name) && !DELEGATION_OK.has(name) && !/^[A-Z]/.test(name)) {
            const hidden = attr(tag, 'aria-hidden', sf) === 'true';
            const role = attr(tag, 'role', sf);
            // listbox/菜单的 option 由父级 roving 键盘统一接管；dialog 外壳自带 tabIndex 与 Esc 钩子；
            // presentation/none 是纯布局壳。这三类不按「裸可点 div」定罪。
            const owned = role === 'option' || role === 'presentation' || role === 'none'
              || (role === 'dialog' && attr(tag, 'tabIndex', sf) !== null);
            const keyboard = role !== null && attr(tag, 'tabIndex', sf) !== null && attr(tag, 'onKeyDown', sf) !== null;
            if (!hidden && !owned && !keyboard && !isBackdrop(tag, sf) && !isStopOnly(tag, sf)) {
              bad.push(`${file.replace(REPO + '\\', '')}:${sf.getLineAndCharacterOfPosition(tag.getStart(sf)).line + 1} <${name}>`);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(bad, `可点 div/span 键盘摸不到（补 role/tabIndex/onKeyDown，或标遮罩）：\n${bad.join('\n')}`).toEqual([]);
  });
});
