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

/** 字面量属性值；表达式（模板拼 id 等）返回 null＝不参与本闸。 */
function literal(tag: ts.JsxOpeningElement | ts.JsxSelfClosingElement, name: string, sf: ts.SourceFile): string | null {
  for (const p of tag.attributes.properties) {
    if (!ts.isJsxAttribute(p) || p.name.getText(sf) !== name) continue;
    return p.initializer && ts.isStringLiteral(p.initializer) ? p.initializer.text : null;
  }
  return null;
}

describe('R667rw DOM id 完整性闸（同文件唯一 + label 指向在场）', () => {
  it('字面量 id 不重复；字面量 htmlFor 都有同文件 id 落点', () => {
    const bad: string[] = [];
    for (const file of walk(join(REPO, 'src'))) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const ids = new Map<string, number[]>();
      const fors: Array<[string, number]> = [];
      const visit = (node: ts.Node): void => {
        const tag = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
        if (tag) {
          const line = sf.getLineAndCharacterOfPosition(tag.getStart(sf)).line + 1;
          const id = literal(tag, 'id', sf);
          if (id) ids.set(id, [...(ids.get(id) ?? []), line]);
          const htmlFor = literal(tag, 'htmlFor', sf);
          if (htmlFor) fors.push([htmlFor, line]);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
      for (const [id, lines] of ids) {
        if (lines.length > 1) bad.push(`${file.replace(REPO + '\\', '')}: id「${id}」重复 @${lines.join(',')}`);
      }
      for (const [forId, line] of fors) {
        if (!ids.has(forId)) bad.push(`${file.replace(REPO + '\\', '')}:${line} htmlFor「${forId}」没有落点`);
      }
    }
    expect(bad, `DOM id 账不平：\n${bad.join('\n')}`).toEqual([]);
  });
});
