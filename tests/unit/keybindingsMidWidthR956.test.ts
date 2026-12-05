import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const css = () => readFileSync(join(REPO, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R956 键位表在中等容器提前收次要列', () => {
  it('536px 容器阈值收起何时/类别两列', () => {
    expect(css()).toMatch(/@container ide-kb \(max-width: 536px\) \{\s*\.ide-kb-col-when, \.ide-kb-col-cat \{ display: none; \}\s*\}/);
  });
});
