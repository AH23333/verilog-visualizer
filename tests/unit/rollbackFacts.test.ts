/**
 * `sys.exec` 回退点那句的 TS 侧证人（#178 第一件／§10.4）。
 * 主人＝`shared/rollbackFacts.ts`，桌面镜像＝`src-tauri/src/mcpserver.rs::render_rollback`，
 * 两头同吃 `shared/rollbackFixtures.json`（桌面那一头走 cargo 臂 `rollback_note_matches_shared_fixtures`）。
 * 这里⛔ 再验一遍渲染算得对不对（那是夹具的活），验的是**接线**：句子有没有主人、谁读它、拿不到时怎么说。
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { renderRollback, rollbackNoteOf, targetNoteOf, type VVRollbackFacts } from '../../shared/rollbackFacts';
import { relOrBadArgs } from '../../extension/src/rollback';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const fx = JSON.parse(read('shared/rollbackFixtures.json')) as
  { cases: Array<{ name: string; facts: { head: string | null; dirty: boolean | null; why: string | null }; note: string }> };

describe('回退点那句（#178 第一件）：一句主人、两壳同文、拿不到就说 unknown', () => {
  it('① 成对夹具逐案＝主人现算的整串（两壳各写一遍＝两份账两个样）', () => {
    expect(fx.cases.length, '夹具案数掉了＝这把尺瞎了（要掉得说清掉去哪了）').toBeGreaterThanOrEqual(6);
    for (const c of fx.cases) {
      expect(renderRollback(c.facts), `案[${c.name}] TS 主人与夹具不同文`).toBe(c.note);
    }
  });

  it('② 缺席与"在场但空"分得开：head⛔ 空串、dirty⛔ 折成 false', () => {
    const empty: VVRollbackFacts = { head: '', dirty: false, why: '' };
    expect(renderRollback(empty), '空串 sha 原样进账＝账上读成"仓库没有 commit"').toBe('rollback head=unknown dirty=false');
    // 读回包那一头才是护栏：空串／字符串"true"一律折成 null＝unknown（⛔ 让实现体的形状错变成一句假话）
    expect(rollbackNoteOf({ rollback: { head: '', dirty: 'true', why: '' } })).toBe('rollback head=unknown dirty=unknown');
    expect(rollbackNoteOf({ rollback: { head: null, dirty: null, why: 'nope' } }))
      .toBe('rollback head=unknown dirty=unknown why=nope');
    expect(rollbackNoteOf({ exitCode: 0 }), '⛔ rollback 也造了一句＝给所有工具凭空写上仓库位置').toBeUndefined();
    expect(rollbackNoteOf({ rollback: 'nope' })).toBeUndefined();
    expect(rollbackNoteOf(undefined)).toBeUndefined();
  });

  it('③ 账本一行＝一条记录：多行 why 出来⛔ 带换行、超长只留前 60 颗码点', () => {
    const one = renderRollback({ head: null, dirty: null, why: 'a\r\nb\nc' });
    expect(one, 'why 里的换行没压平＝一行账被劈成三行').toBe('rollback head=unknown dirty=unknown why=a b c');
    expect(one).not.toMatch(/[\r\n]/);
    const long = renderRollback({ head: null, dirty: null, why: 'x'.repeat(80) });
    expect(long.split('why=')[1]).toHaveLength(60);
  });

  it('④ 接线：探针有生产读者、进账那行吃主人、桌面镜像同读法（写了没人读＝#148 那族）', () => {
    const shell = read('extension/src/toolsShell.ts');
    const registry = read('extension/src/toolRegistry.ts');
    const rs = read('src-tauri/src/mcpserver.rs');
    expect(shell, '探针定义了而 handler ⛔ 叫＝回退点永远是 null（恒真的一句假话）').toContain('const rollback = await probeRollback(cwd)');
    expect(shell.match(/return \{ exitCode: 0[\s\S]*?\};/)?.[0] ?? '', '成功那面没带 rollback＝agent 拿不到位置').toContain('rollback');
    expect(shell, '失败那面（超时/非零退出）没带 rollback＝坏的那一枪反而没说位置（R529/X8 起失败支共吃 execFailReply，rollback 随回包另拼）').toContain('return { ...execFailReply(err, t0), rollback };');
    expect(registry, '进账那句没吃主人＝两壳各写一遍（note 走 noteBits：回退点那句＋工程外标）').toContain('const noteBits = [rollbackNoteOf(out),');
    expect(registry, '进账行仍把 noteBits 上账（回退点那句⛔ 被无标折丢）').toContain("audit(approved ? 'approved' : 'auto', noteBits.length ? noteBits.join('；') : undefined);");
    expect(registry, '主人 import 不在场＝上一行是抄来的字面串').toContain("from '../../shared/rollbackFacts'");
    expect(rs, '桌面 handler ⛔ 探针＝扩展壳记位置而桌面不记＝同一发两壳两脸').toContain('let rollback = probe_rollback(root)');
    expect(rs, '桌面成功那行 ⛔ 交 note（note_bits 数组里第一颗就是回退点那句）').toContain('rollback_note_of(&result),');
    expect(rs, '桌面回包缺 rollback 那颗＝契约 returns 说的东西交不出').toContain('"rollback": { "head": rollback.head, "dirty": rollback.dirty, "why": rollback.why }');
  });

  it('⑤ 说明书两处同文：契约 returns 与桌面注册表都点名 rollback 的形状（#124 那一族）', () => {
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json')) as { tools: Record<string, { returns?: string }> };
    const want = 'rollback:{head:string|null,dirty:boolean|null,why:string|null}';
    expect(contract.tools['sys.exec']?.returns ?? '', '契约没说回包带回退点＝agent 按说明书读不到').toContain(want);
    expect(read('src-tauri/src/mcpserver.rs'), '桌面注册表的 returns ⛔ 补＝第四份说明书（对账由 tauriMirror 逐字跑）').toContain(want);
  });

  // 2026-11-05 面④收口：受力路径进账（审计只记散列的缺口）
  describe('目标那句（面④收口）：路径键窄名册、工程内相对化、两壳同一颗夹具', () => {
    const tc = (JSON.parse(read('shared/rollbackFixtures.json')) as
      { targetCases: { cases: Array<{ name: string; root: string | null; out: unknown; note: string | null }> } }).targetCases.cases;

    it('① 成对夹具逐案＝主人现算的整串（与桌面 target_note_of 同一张表）', () => {
      expect(tc.length, '夹具案数掉了＝这把尺瞎了').toBeGreaterThanOrEqual(6);
      for (const c of tc) {
        expect(targetNoteOf(c.out, c.root ?? undefined), `案[${c.name}] TS 主人与夹具不同文`).toBe(c.note ?? undefined);
      }
    });

    it('② 边界钉死：args 原值永⛔ 入账（content/base64/command 那族＝R218）＋没产物的回包不交', () => {
      expect(targetNoteOf({ uri: 'D:/p/a.v' }, 'D:/p'), '工程内＝根相对').toBe('目标：a.v');
      expect(targetNoteOf({ ok: true, created: true }, 'D:/p'), 'createFile 的回包脸 {uri} 在场才有话说——没 uri 键＝不交').toBeUndefined();
      expect(targetNoteOf(undefined)).toBeUndefined();
      // 敏感面：这颗函数连 args 都收不到（签名只吃回包）——「内容不进账」由形状保证，⛔ 靠自觉
      expect(read('shared/rollbackFacts.ts'), '边界注释被摘＝后人会以为可以记 args').toContain('永⛔ 入账：args 里的任何东西');
    });

    it('③ 接线：两壳的成功臂都吃这颗主人（写了没人读＝#148 那族）', () => {
      const registry = read('extension/src/toolRegistry.ts');
      const rs = read('src-tauri/src/mcpserver.rs');
      expect(registry, '扩展壳 noteBits 没带受力路径那句＝同一发两壳两脸').toContain('targetNoteOf(out, projectRoot(context).fsPath)');
      expect(registry, "那颗根⛔ 从 `./dispatch` 拉静态边（dispatch 静态 import 本档＝成环；主人住 `projectRootDomain.ts`）").not.toMatch(/from '\.\/dispatch'/);
      expect(registry, '执行器吃的根＝那颗主人，⛔ 第三份"打开的那个文件夹"写法').toContain("import { projectRoot } from './projectRootDomain'");
      expect(rs, '桌面成功臂没吃 target_note_of').toContain('target_note_of(&result, root),');
    });
  });

  // 2026-11-07（双壳行为差扫查）：`relOrBadArgs` 与桌面 `api_rel` 吃同一张表——R414 空白闸此前漏在这颗上
  // （同一枪 `'   '` 桌面 BAD_ARGS、扩展壳漏到下游换 NOT_FOUND＝两壳两码）。sanitizeRel 那对住 vscodeShell。
  describe('relOrBadArgs ⇔ shared/pathFixtures.json（桌面 api_rel 同一张表）', () => {
    const pf = JSON.parse(read('shared/pathFixtures.json')) as { cases: Array<{ in: string; ok?: string; refuse?: boolean; why?: string }> };
    it('夹具非空＋逐案：ok 原样过、refuse 一律 BAD_ARGS', () => {
      expect(pf.cases.length, '夹具案数掉了＝这把尺瞎了').toBeGreaterThanOrEqual(13);
      for (const c of pf.cases) {
        if (c.ok !== undefined) {
          expect(relOrBadArgs(c.in, 'fixture'), `合法形状被改：${JSON.stringify(c.in)}`).toBe(c.ok);
        } else {
          let code = '';
          try { relOrBadArgs(c.in, 'fixture'); } catch (e) { code = String((e as { message?: string })?.message ?? e).slice(0, 14); }
          expect(code, `${c.why ?? ''}：${JSON.stringify(c.in)} 没拒`).toBe('[API_BAD_ARGS]');
        }
      }
    });
    it('R414 定点：整串空白⇒BAD_ARGS（⛔ 漏到下游换码）', () => {
      let hit = '';
      try { relOrBadArgs('   ', 'fixture'); } catch (e) { hit = String((e as { message?: string })?.message ?? e); }
      expect(hit, '空白闸又漏了（一句空白点名整棵工程）').toContain('整串空白');
    });
  });
});
