/**
 * R239／#168：**发版那两条命令的叙述**第一次有尺——准绳＝`package.json` 里那两颗**真串**。
 *
 * 为什么现在要有这颗：`app:build`／`ext:package` 是这产品唯一那道出货闸（仓里⛔ CI，R232／#165 起
 * 这两条自己踩测试）。README 与 PRODUCT_FORM 各有一张"日常命令"表在告诉用户**它会先跑什么**，
 * 而那一串话此前⛔ 任何尺钉过：R232 把测试腿加进串里时，文档是靠我手抄改的；下一次再加一条腿
 * （或删一条），文档可以安静地继续说旧的那套——用户据此决定要不要等那十几分钟、红的是什么在拦他。
 *
 * 两头判据：**owner 的每一条腿都要被点名**（漏一条＝文档在少说，正向）・**文档点名的命令片段必须真在串里**
 * （多一条＝文档在无中生有，反向）。命令片段按 `&&` 拆并去掉 flags／`-C extension` 前缀，
 * 所以 `cargo test --manifest-path src-tauri/Cargo.toml` 与 `cargo test` 是**同一条腿**（⛔ 比字面）。
 * 另加一条：README 那句「⛔ 再用基座那条 gulp 打包线」是**废止陈述**——所有 scripts ⛔ 含 `gulp`。
 * ⚠ 射程＝**活叙述**那四处锚点（README 两处＋README 命令块一处＋PRODUCT_FORM 表两行）；
 *   历史节（CHANGELOG／§8BY 那些"当时怎么改的"）⛔ 在射程内＝毁证据（与 `shared/selfClaims.json` 同一口径）。
 */
import { readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel.split('/').join(sep)), 'utf8');
const scripts = JSON.parse(read('package.json')).scripts as Record<string, string>;

/** 一条腿的正名：`pnpm -C extension X` ⇒ `X`（那颗 `-C extension` 只是"在扩展子包里跑"，⛔ 算两条腿）・去 flags・压空白。 */
const canon = (step: string): string => step.trim()
  .replace(/^pnpm\s+-C\s+extension\s+/, '')
  .replace(/--manifest-path\s+\S+/g, '').replace(/\s+/g, ' ').trim();
const legsOf = (script: string): string[] => scripts[script].split('&&').map(canon).filter(Boolean);

/** 腿名 → 文档里可能怎么写（中文叙述的别名，逐颗写死，⛔ 模糊匹配）。 */
const ALIAS: Record<string, string[]> = {
  'pnpm test': ['`pnpm test`', '测试'],
  'pnpm ext:build': ['`pnpm ext:build`', '宿主产物'],
  'cargo test': ['`cargo test', 'cargo test'],
  'tauri build': ['`tauri build`', 'tauri build'],
  'typecheck': ['typecheck'],
  'pnpm build': ['`pnpm build`', '构建'],
  'webview:sync': ['`webview:sync`', '同步'],
  'package': ['vsce', '`.vsix`', '`package`'],
};

/** 活叙述锚点：一颗＝（档・**逐字** locating 串・归属那颗脚本）。锚点找不到＝叙述被改了而本尺⛔ 跟着改（③ 那格当场红）。 */
const SITES: Array<{ file: string; anchor: string; script: string }> = [
  { file: 'README.md', anchor: '出安装包 `pnpm app:build`（R232／#165 起这条先跑', script: 'app:build' },
  { file: 'README.md', anchor: '这条现在自带 `pnpm ext:build` ＋ `pnpm test` ＋ `cargo test` 三腿', script: 'app:build' },
  { file: 'README.md', anchor: '桌面安装包＝`pnpm app:build`（先 `pnpm ext:build` ＋ `pnpm test` ＋ `cargo test`，再官方 tauri build）', script: 'app:build' },
  { file: 'README.md', anchor: '扩展壳安装物＝`pnpm ext:package` 出 .vsix（同样先 typecheck ＋ 测试）', script: 'ext:package' },
  { file: 'docs/PRODUCT_FORM_AND_HANDOFF.md', anchor: '**发版**：`pnpm ext:build` → `pnpm test` → `cargo test --manifest-path', script: 'app:build' },
  { file: 'docs/PRODUCT_FORM_AND_HANDOFF.md', anchor: '现＝typecheck ＋ `pnpm test` ＋ 构建 ＋ 同步 ＋ vsce', script: 'ext:package' },
];

/** 文档一行里"像命令"的反引号片段（⛔ 把 `pnpm app:build` 这类**脚本名**算成腿，另由 SCRIPTS 那支放行）。 */
const SCRIPT_NAMES = Object.keys(scripts).flatMap((s) => [`pnpm ${s}`, `\`pnpm ${s}\``]);
function commandSpans(line: string): string[] {
  return (line.match(/`[^`]+`/g) ?? [])
    .map((s) => s.replace(/`/g, ''))
    .filter((s) => /^(pnpm|cargo|tauri|npm|node|vite)\b/.test(s) || s.includes('&&'));
}

/** 只取**那一小句**（锚点起到行尾）：同一行常带别的命令的话（`cargo build` 那句讲的是首次编译依赖，
 *  ⛔ 是 `app:build` 的一条腿——整行扫＝把我的合法提及当成谎，名册 915 那一族"谓词太宽"）。 */
function clauseOf(site: { file: string; anchor: string }): string {
  const line = read(site.file).split('\n').find((l) => l.includes(site.anchor))!;
  return line.slice(line.indexOf(site.anchor));
}

describe('发版叙述 ⇔ `package.json` 真串（#168・两头判据）', () => {
  it('① 射程在场：两处发版脚本各⩾3 条腿・六个锚点各命中恰一颗（读到空＝下面每格恒真）', () => {
    expect(legsOf('app:build').length, '`app:build` 的腿读到空＝② 每颗断言恒真').toBeGreaterThanOrEqual(3);
    expect(legsOf('ext:package').length, '`ext:package` 的腿读到空＝同上').toBeGreaterThanOrEqual(3);
    expect(SITES.length, '锚点名册读空＝这把尺⛔ 开火').toBeGreaterThanOrEqual(4);
    for (const s of SITES) {
      const hits = read(s.file).split('\n').filter((l) => l.includes(s.anchor));
      expect(hits.length, `${s.file} 里锚点「${s.anchor.slice(0, 26)}…」命中 ${hits.length} 颗（应为恰一颗）`).toBe(1);
    }
  });

  it('② 正向：真串里每一条腿都被那句活叙述点名（加一条腿而文档没说＝文档在少说）', () => {
    for (const script of ['app:build', 'ext:package']) {
      const claims = SITES.filter((s) => s.script === script).map(clauseOf);
      const missing = legsOf(script).filter((leg) => !claims.some((line) => (ALIAS[leg] ?? [leg]).some((a) => line.includes(a))));
      expect(missing, `${script} 的这些腿在真串里而⛔ 被任何一句活叙述点名：${missing.join(' / ')}`).toEqual([]);
    }
  });

  it('③ 反向：那句活叙述点名的命令片段⛔ 属于真串（文档写了一条不存在的腿＝无中生有）', () => {
    const unknown: string[] = [];
    for (const s of SITES) {
      for (const span of commandSpans(clauseOf(s))) {
        if (SCRIPT_NAMES.includes(span)) continue;                 // `pnpm app:build` 这类是**脚本名**
        if (legsOf(s.script).includes(canon(span))) continue;      // 同一条腿（flags／-C 前缀已抹平）
        unknown.push(`${s.file} ｜ ${s.script} ｜ 文档写「${span}」而真串里没有这一腿`);
      }
    }
    expect(unknown, '这些命令片段⛔ 在 `package.json` 那颗串里：\n' + unknown.join('\n')).toEqual([]);
  });

  it('④ 废止陈述：README 说⛔ 再用基座那条 gulp 打包线 ⇒ 所有 scripts 里⛔ 得有 gulp', () => {
    const readme = read('README.md');
    expect(readme, 'README 那句"⛔ 再用基座那条 gulp 打包线"没了＝本格的反面陈述要跟着改').toContain('gulp 打包线');
    const withGulp = Object.entries(scripts).filter(([, v]) => v.includes('gulp')).map(([k]) => k);
    expect(withGulp, `这些官方命令又去吃已废止的基座 gulp 线：${withGulp.join(' / ')}`).toEqual([]);
  });

  it('⑤ 正件（⛔ 恒真）：canon 真的把同一条腿认成一条・腿名没 alias 的会自己红', () => {
    expect(canon('cargo test --manifest-path src-tauri/Cargo.toml'), '带 flags 的那条必须认成 `cargo test`').toBe('cargo test');
    expect(canon('pnpm -C extension webview:sync'), '`-C extension` 前缀必须抹平').toBe('webview:sync');
    // 别名词表⛔ 覆盖所有腿＝② 会拿腿名本身去比（漏一行是红，⛔ 静默放行）
    const uncovered = [...new Set(['app:build', 'ext:package'].flatMap(legsOf))].filter((leg) => !ALIAS[leg]);
    expect(uncovered, `这些腿没写别名，② 那一档会退化成"腿名字面必须在文档里"：${uncovered.join(' / ')}`).toEqual([]);
  });
});
