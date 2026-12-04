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

describe('R667rv aria-controls 必带状态（展开/选中）闸', () => {
  it('挂 aria-controls 的按钮同时给 aria-expanded 或 tab 的 aria-selected', () => {
    const bad: string[] = [];
    for (const file of walk(join(REPO, 'src'))) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node): void => {
        const tag = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
        if (tag && tag.tagName.getText(sf) === 'button') {
          const controls = attr(tag, 'aria-controls', sf);
          if (controls !== null) {
            const expanded = attr(tag, 'aria-expanded', sf) !== null;
            const selected = attr(tag, 'role', sf) === 'tab' && attr(tag, 'aria-selected', sf) !== null;
            if (!expanded && !selected) {
              bad.push(`${file.replace(REPO + '\\', '')}:${sf.getLineAndCharacterOfPosition(tag.getStart(sf)).line + 1} ${controls}`);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(bad, `aria-controls 没有配套状态（读屏不知道是开还是关）：\n${bad.join('\n')}`).toEqual([]);
  });
});
