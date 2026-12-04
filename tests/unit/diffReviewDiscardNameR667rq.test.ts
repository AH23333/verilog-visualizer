import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { EN } from '../../src/i18n/en';

const src = readFileSync(join(__dirname, '..', '..', 'src/app/DiffReviewCard.tsx'), 'utf8');
const sf = ts.createSourceFile('DiffReviewCard.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function attrText(tag: ts.JsxOpeningElement | ts.JsxSelfClosingElement, name: string): string | null {
  for (const p of tag.attributes.properties) {
    if (!ts.isJsxAttribute(p) || p.name.getText(sf) !== name) continue;
    const init = p.initializer;
    if (!init) return '';
    if (ts.isStringLiteral(init)) return init.text;
    if (ts.isJsxExpression(init) && init.expression && ts.isCallExpression(init.expression)) {
      const a = init.expression.arguments[0];
      if (a && ts.isStringLiteral(a)) return a.text;
    }
    return init.getText(sf);
  }
  return null;
}

describe('R667rq 丢弃块按钮可访问名包含可见文字（WCAG 2.5.3）', () => {
  it('aria-label 的键以可见文字「丢弃这块」开头，且英文表两键同批在场', () => {
    const hits: Array<{ aria: string; visible: string }> = [];
    const visit = (node: ts.Node): void => {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText(sf) === 'button' && attrText(node.openingElement, 'data-vv-review-discard') !== null) {
        const aria = attrText(node.openingElement, 'aria-label') ?? '';
        const visible = node.children
          .map((c) => {
            if (ts.isJsxText(c)) return c.text.trim();
            if (ts.isJsxExpression(c) && c.expression && ts.isCallExpression(c.expression)) {
              const a = c.expression.arguments[0];
              if (a && ts.isStringLiteral(a)) return a.text;
            }
            return '';
          })
          .join('')
          .trim();
        hits.push({ aria, visible });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(h.visible).toBeTruthy();
      expect(h.aria.startsWith(h.visible), `可访问名「${h.aria}」不含可见文字「${h.visible}」`).toBe(true);
    }
    expect(EN['丢弃这块（第 {n} 块）']).toBeTruthy();
    expect(EN['丢弃第 {n} 块']).toBeUndefined();
  });
});
