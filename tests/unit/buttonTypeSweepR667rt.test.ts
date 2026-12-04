import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO = join(__dirname, '..', '..');

function* walk(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!/node_modules|dist|\.tmpbuild/.test(p)) yield* walk(p);
    } else if (/\.tsx$/.test(e.name)) yield p;
  }
}

describe('R667rt 全仓按钮 type 归零闸（c473～c506 扫荡的收口）', () => {
  it('每颗 <button> 都显式写了 type（缺省＝submit，回车会误提交表单）', () => {
    const bad: string[] = [];
    for (const file of walk(join(REPO, 'src'))) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node): void => {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          if (node.tagName.getText(sf) === 'button') {
            const hasType = node.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === 'type');
            if (!hasType) bad.push(`${file.replace(REPO + '\\', '')}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(bad, `按钮缺 type（补 type="button"，真提交钮才写 submit）：\n${bad.join('\n')}`).toEqual([]);
  });
});
