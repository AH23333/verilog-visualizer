import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', '..', 'src/components/SandboxExpandModal.tsx'), 'utf8');
const sf = ts.createSourceFile('SandboxExpandModal.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function scan(): { total: number; missing: number } {
  let total = 0;
  let missing = 0;
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === 'button') {
      total += 1;
      if (!node.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === 'type')) missing += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { total, missing };
}

describe('R667qy 沙盒放大弹窗按钮不默认 submit', () => {
  it('4 颗 button 全带 type=button', () => {
    expect(scan()).toEqual({ total: 4, missing: 0 });
  });
});
