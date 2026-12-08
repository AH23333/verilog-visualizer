import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', '..', 'src/app/AIPanel.tsx'), 'utf8');

function buttonTypes(text: string): { total: number; missing: number[]; values: string[] } {
  const sf = ts.createSourceFile('AIPanel.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const missing: number[] = [];
  const values: string[] = [];
  let total = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (node.tagName.getText(sf) === 'button') {
        total += 1;
        const attr = node.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(sf) === 'type');
        if (!attr) missing.push(node.getStart(sf));
        else values.push(attr.initializer?.getText(sf) ?? '');
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { total, missing, values };
}

describe('R667qj AI 面板按钮不默认 submit', () => {
  it('27 颗 button 全带 type，且表单保存钮仍是 submit', () => {
    const { total, missing, values } = buttonTypes(src);
    expect(total).toBe(27);
    expect(missing).toEqual([]);
    expect(values.filter((v) => v === '"submit"')).toHaveLength(1);
    expect(values.filter((v) => v === '"button"')).toHaveLength(26);
  });
});
