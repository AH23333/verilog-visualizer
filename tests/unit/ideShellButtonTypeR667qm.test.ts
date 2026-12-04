import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', '..', 'src/app/IdeShell.tsx'), 'utf8');
const sf = ts.createSourceFile('IdeShell.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function scan(): { total: number; missing: number[] } {
  let total = 0;
  const missing: number[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === 'button') {
      total += 1;
      if (!node.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === 'type')) missing.push(node.getStart(sf));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { total, missing };
}

describe('R667qm 工作台壳按钮不默认 submit', () => {
  it('20 颗 button 全带 type=button', () => {
    expect(scan()).toEqual({ total: 20, missing: [] });
    expect(src.match(/<button type="button"/g)).toHaveLength(20);
  });
});
