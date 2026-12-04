import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { EN } from '../../src/i18n/en';

const src = readFileSync(join(__dirname, '..', '..', 'src/components/SandboxSidebar.tsx'), 'utf8');
const sf = ts.createSourceFile('SandboxSidebar.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** t('键') 调用实参的键；非 t(字面量) 形返回 null。 */
function tKey(node: ts.Expression | undefined): string | null {
  if (!node || !ts.isCallExpression(node)) return null;
  const a = node.arguments[0];
  return a && ts.isStringLiteral(a) ? a.text : null;
}

describe('R667rs 查看内部电路按钮可访问名含可见文字', () => {
  it('可见字与 aria-label 同键（含省略号），英文表在场', () => {
    const rows: Array<{ aria: string | null; visible: string | null }> = [];
    const visit = (node: ts.Node): void => {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText(sf) === 'button') {
        const aria = node.openingElement.attributes.properties.find(
          (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(sf) === 'aria-label',
        );
        const ariaKey = aria && aria.initializer && ts.isJsxExpression(aria.initializer)
          ? tKey(aria.initializer.expression)
          : null;
        if (ariaKey && ariaKey.startsWith('查看内部电路')) {
          const expr = node.children.find((c): c is ts.JsxExpression => ts.isJsxExpression(c) && !!c.expression);
          rows.push({ aria: ariaKey, visible: expr ? tKey(expr.expression) : null });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.visible).toBe('查看内部电路…');
      expect(r.aria).toBe(r.visible);
    }
    expect(EN['查看内部电路…']).toBeTruthy();
  });
});
