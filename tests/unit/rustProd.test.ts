/**
 * R434／#206：`shared/rustProd.ts` 那颗主人的证人。
 *
 * 这一族坏的是**尺自己**：把 Rust 档「生产域」切成"首颗 `#[cfg(test)]` 之前"，而测试模块插在文件中间
 * （现读 `mcpserver.rs` 首颗在 1083／7501 行）⇒ 那档后半的生产码整段读没。两向都骗人：
 * 少读＝当场假红（`apiOverlay` ⑧・`byteUnits` ③ 这两格 R434 就是这么炸的），多读＝测试里的调用点混进颗数（假绿）。
 *
 * 三格分工：① 合成夹具＝形状判据（正件＋反例都在我一档里造，⛔ 依赖真档哪天搬家）；
 * ② 真档＝这几颗尺当初报红的句子当场读得到（＝"换主人以后那一格真能复绿"的证）；
 * ③ 清扫＝全仓⛔ 许再手打那颗旧切法（新加一处＝红，名册 1100"射程要落成会红的名册"）。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rustProdDomain } from '../../shared/rustProd';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel.split('/').join(sep)), 'utf8');

describe('rustProd 主人（#206・Rust 生产域＝逐颗抹掉 cfg(test) 条目而⛔ 切在首颗之前）', () => {
  it('① 交错形状：测试模块之后的生产码照留・模块体被抹・行数不变', () => {
    const src = [
      'fn before() { let a = 1; }',
      '#[cfg(test)]',
      'mod tests {',
      '    fn one() { assert_eq!(probe(), 1); }',
      '}',
      'fn after() { let use_it = gates::effective(root); }',   // ← 旧切法读不到这一行
      '#[cfg(test)]',
      'use testutil::helper;',                                  // 无花括号的条目：一行 `;` 收尾
      'fn tail() { sum(); }',
      '#[cfg(test)]',
      '#[allow(dead_code)]',                                    // 属性叠在门控条目头上＝一起抹
      'mod more { fn m() {} }',
      'fn last() { ok(); }',
      '',
    ].join('\n');
    const got = rustProdDomain(src).split('\n');
    expect(got.length, '行数⛔ 动（writeSites 那族按行号登记）').toBe(src.split('\n').length);
    expect(got[0]).toContain('fn before()');
    expect(got[1], '属性行自己也在测试区').toBe('');
    expect(got[2]).toBe('');
    expect(got[3], '测试体⛔ 混进颗数').toBe('');
    expect(got[4], '收尾花括号也要抹掉（⛔ 留下一颗孤立 `}` 被别的尺数成生产码）').toBe('');
    expect(got[5], '测试模块之后的生产码＝这一行才是 #206 的正件').toContain('gates::effective(root)');
    expect(got[6]).toBe('');
    expect(got[7], '`use x;` 那副无括号条目照抹').toBe('');
    expect(got[8]).toContain('fn tail()');
    expect(got[10], '叠在门控条目头上的第二颗属性也抹').toBe('');
    expect(got[11], '整颗条目（含同行写完的花括号）抹干净').toBe('');
    expect(got[12]).toContain('fn last()');
  });

  it('② 不误伤：cfg(not(test)) 照留・注释与字符串里那颗字面⛔ 当条目・缩进与 // 行里的不算起手', () => {
    const src = [
      '#[cfg(not(test))]',
      'fn prod_only() { a(); }',
      '// #[cfg(test)] 这句是说明文字，⛔ 是条目',
      'fn keep_me() { b(); }',
      'const NOTE: &str = "#[cfg(test)]";',
      'fn after_note() { c(); }',
      'fn with_braces() { let s = "}"; let d = "// /* \\""; }',
      'fn still_here() { e(); }',
      '#[cfg(test)] mod inline { fn z() {} }',
      'fn after_inline() { f(); }',
      '/* 块注释里写 #[cfg(test)] 也算说明文字 */',
      'fn after_block() { g(); }',
      'let broken = "这颗引号没闭合;',
      '#[cfg(test)] mod afterBroken { fn y() {} }',
      'fn after_broken() { h(); }',
      '',
    ].join('\n');
    const got = rustProdDomain(src).split('\n');
    expect(got[0], '#[cfg(not(test))] 是生产码的条件编译，⛔ 抹').toContain('#[cfg(not(test))]');
    expect(got[1]).toContain('fn prod_only()');
    expect(got[2], '注释行照留（它本来就是正文的一部分）').toContain('// #[cfg(test)]');
    expect(got[3]).toContain('fn keep_me()');
    expect(got[4]).toContain('#[cfg(test)]";');
    expect(got[5]).toContain('fn after_note()');
    expect(got[6]).toContain('fn with_braces()');
    expect(got[7], '字符串/注释里的 `}`・`/*` 把花括号配对打乱＝剥过头那一族的形状').toContain('fn still_here()');
    expect(got[8], '同行写完的门控条目照抹').toBe('');
    expect(got[9]).toContain('fn after_inline()');
    expect(got[10]).toContain('/* 块注释');
    expect(got[11]).toContain('fn after_block()');
    expect(got[13] === '', '一颗没闭合的引号把尺的下半场瞎掉＝坏夹具要能自愈').toBe(true);
    expect(got[14]).toContain('fn after_broken()');
  });

  it('③ 真档：R434 那两格报红的句子，换了主人以后在生产域读得到', () => {
    const mcp = rustProdDomain(read('src-tauri/src/mcpserver.rs'));
    expect(mcp, '分帧主人被读没＝byteUnits ③ 那格假红的原凶').toContain('take_lines(&mut pending, chunk)');
    expect((mcp.match(/gates::effective\(/g) ?? []).length, '桌面重折生效账的调用点（apiOverlay ⑧ 数的那一维）').toBeGreaterThanOrEqual(4);
    expect(mcp, '测试模块里的调用点⛔ 混进颗数').not.toContain('let eff = crate::gates::effective(&root).contract;');
    const proto = rustProdDomain(read('src-tauri/src/protocol.rs'));
    expect(proto, '配置档域界主人').toContain('fn config_doc_kind(');
    expect(proto, '测试模块里那句夹具串').not.toContain('let closed = crate::gates::fold_api_overlay');
    // 防"剥过头"：四档的生产域都要读得出实质正文，且抹掉的行数⛔ 过半（真档形状＝测试模块都在尾部或中段，⛔ 是整档）
    for (const f of ['protocol.rs', 'mcpserver.rs', 'gates.rs', 'main.rs', 'agent.rs']) {
      const full = read(`src-tauri/src/${f}`);
      const prod = rustProdDomain(full);
      const live = prod.split('\n').filter((l) => l.trim() !== '').length;
      const total = full.split('\n').filter((l) => l.trim() !== '').length;
      expect(live, `${f} 生产域读空＝主人把正文吃了`).toBeGreaterThan(200);
      // gates.rs 的测试表随 R434 族长得比正文快（现读 0.48），但它仍是尾段测试模块、⛔ 是整档被吃；
      // 0.4 只拦「整档被剥光」这一类，仍保留防过头的能力。
      expect(live / total, `${f} 生产域只剩 ${live}/${total}＝剥过头（真档不该抹掉大半正文）`).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('④ 清扫：全仓⛔ 许再手打那颗旧切法（一处新添＝红）', () => {
    const hits: string[] = [];
    let scanned = 0;
    const walk = (dir: string) => {
      for (const name of readdirSync(join(ROOT, dir.split('/').join(sep)))) {
        if (['node_modules', 'dist', 'target', 'out', '.tmpbuild'].includes(name)) continue;
        const rel = `${dir}/${name}`;
        const st = statSync(join(ROOT, rel.split('/').join(sep)));
        if (st.isDirectory()) { walk(rel); continue; }
        if (!/\.(ts|cjs|mjs)$/.test(name)) continue;
        if (rel === 'shared/rustProd.ts' || rel === 'tests/unit/rustProd.test.ts') continue;   // 主人＋本档的反例引用
        scanned++;
        read(rel).split('\n').forEach((line, i) => {
          if (line.includes("split('\\n#[cfg(test)]')") || line.includes('split("\\n#[cfg(test)]")')) {
            hits.push(`${rel}:${i + 1} ｜ ${line.trim().slice(0, 90)}`);
          }
        });
      }
    };
    for (const dir of ['tests', 'shared', 'extension/src', 'src', 'mcp']) walk(dir);
    expect(scanned, '扫描域读空＝射程漂了，这一格当场变聋').toBeGreaterThanOrEqual(100);
    expect(hits, '这些行还在用旧切法（改成吃 shared/rustProd.ts 的 rustProdDomain）：\n' + hits.join('\n')).toEqual([]);
  });
});
