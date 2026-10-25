import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { CODE_VERDICTS } from '../../shared/apiVerdicts';

/**
 * R219／#124：agent 面文档那句"错误标签"从**手打**改成**由主人生成**，这颗尺钉的就是"别再手抄"。
 * 判据⛔ 自我循环：文档那份名单 ↔ 两壳源码里**真打得出来**的码（`extension/src/*.ts` 的 `[API_X]` 字面串
 * ＋`src-tauri/src/*.rs` 的 `errf("X"` 实参）是两颗独立出处；主人只当"名单该等于谁"的那颗基准。
 */
const OWNER = Object.keys(CODE_VERDICTS).sort();

function tsCodes(): Set<string> {
  const out = new Set<string>();
  for (const f of readdirSync('extension/src').filter((n) => n.endsWith('.ts'))) {
    const t = readFileSync(`extension/src/${f}`, 'utf8');
    for (const m of t.matchAll(/\[API_([A-Z_]+)\]/g)) out.add(m[1]);
  }
  return out;
}
function rustCodes(): Set<string> {
  const out = new Set<string>();
  for (const f of readdirSync('src-tauri/src').filter((n) => n.endsWith('.rs'))) {
    const t = readFileSync(`src-tauri/src/${f}`, 'utf8');
    for (const m of t.matchAll(/errf\(\s*"([A-Z_]+)"/g)) out.add(m[1]);
  }
  return out;
}
function docCodes(): string[] {
  const line = readFileSync('docs/API_REFERENCE.md', 'utf8')
    .split('\n').find((l) => l.includes('**错误标签**'));
  expect(line, 'API_REFERENCE 里那句「错误标签」不见了（生成器漂了＝本颗该红）').toBeTruthy();
  return [...(line as string).matchAll(/`\[API_([A-Z_]+)\]`/g)].map((m) => m[1]).sort();
}

describe('R219／#124：错误标签那份名单由主人渲染，两壳真打得出的码⛔ 漏进说明书', () => {
  it('①说明书那份名单 == 主人的键集（同源，⛔ 手打、⛔ 少列、⛔ 多列）', () => {
    expect(docCodes()).toEqual(OWNER);
    expect(OWNER.length, '主人⛔ 认不得任何码＝这颗尺空转').toBeGreaterThan(5);
  });

  it('②两壳源码里真会交回的每颗码，都⛔ 在主人表外（新码没进表＝`verdictFor` 悄悄落 error，#137 那一族）', () => {
    const emitted = [...new Set([...tsCodes(), ...rustCodes()])].sort();
    expect(emitted.length).toBeGreaterThan(5);   // 现读基准：源码里真有码可打，⛔ 拿空集糊过判据
    const orphans = emitted.filter((c) => !OWNER.includes(c));
    expect(orphans, `这些码两壳会交回却⛔ 进 CODE_VERDICTS：${orphans.join(', ')}`).toEqual([]);
  });

  it('③生成器⛔ 再手打名单（静态锚：那句里⛔ 有任何一颗码的字面串留在 apiDoc.ts 里）', () => {
    const gen = readFileSync('extension/src/apiDoc.ts', 'utf8');
    expect(gen).toContain('Object.keys(CODE_VERDICTS)');
    for (const c of OWNER) expect(gen, `apiDoc.ts 里又手打了 ${c}`).not.toContain(`[API_${c}]`);
  });

  it('④那句要说得出"共几颗"，且那颗数由主人生成（⛔ 再写死一个数——名册 865：并行会话会换掉"当前颗数"）', () => {
    const line = readFileSync('docs/API_REFERENCE.md', 'utf8').split('\n').find((l) => l.includes('**错误标签**')) as string;
    expect(line).toContain(`共 ${OWNER.length} 颗`);
    expect(line).toContain('shared/apiVerdicts.ts');
  });
});
