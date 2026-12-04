import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/Home.tsx'), 'utf8');
const sf = ts.createSourceFile('Home.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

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

describe('R667qk 欢迎页按钮不默认 submit', () => {
  it('9 颗 button 全带 type=button', () => {
    const { total, missing } = scan();
    expect(total).toBe(9);
    expect(missing).toEqual([]);
    expect(src.match(/<button type="button"/g)).toHaveLength(9);
  });
});
