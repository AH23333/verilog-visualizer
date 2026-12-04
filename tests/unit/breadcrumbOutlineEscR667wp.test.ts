import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wp：面包屑/大纲 Esc 不冒到外壳', () => {
  it('两处都 preventDefault + stopPropagation 后再还焦编辑器', () => {
    const crumbs = readFileSync(resolve(process.cwd(), 'src/app/Breadcrumbs.tsx'), 'utf8');
    const outline = readFileSync(resolve(process.cwd(), 'src/app/OutlineView.tsx'), 'utf8');
    expect(crumbs).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); focusActiveEditor(); }");
    expect(outline).toContain("if (e.key === 'Escape') {\n      e.preventDefault();\n      e.stopPropagation();\n      focusActiveEditor();\n    }");
  });
});
