import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', '..', 'src/app/DiffReviewCard.tsx'), 'utf8');
const sf = ts.createSourceFile('DiffReviewCard.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function count(): { total: number; missing: number } {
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

describe('R667ql 差异审阅卡按钮不默认 submit', () => {
  it('丢弃块/丢弃新文件/全部丢弃/展开明细 4 颗全带 type=button', () => {
    expect(count()).toEqual({ total: 4, missing: 0 });
    expect(src.match(/<button type="button"/g)).toHaveLength(4);
  });
});
