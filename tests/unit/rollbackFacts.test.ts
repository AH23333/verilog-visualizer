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
import { renderRollback, rollbackNoteOf, type VVRollbackFacts } from '../../shared/rollbackFacts';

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
    expect(shell.match(/return \{\n\s*exitCode: typeof e2[\s\S]*?\};/)?.[0] ?? '', '失败那面（超时/非零退出）没带 rollback＝坏的那一枪反而没说位置').toContain('rollback');
    expect(registry, '进账那句没吃主人＝两壳各写一遍（note 走 noteBits：回退点那句＋工程外标）').toContain('const noteBits = [rollbackNoteOf(out),');
    expect(registry, '进账行仍把 noteBits 上账（回退点那句⛔ 被无标折丢）').toContain("audit(approved ? 'approved' : 'auto', noteBits.length ? noteBits.join('；') : undefined);");
    expect(registry, '主人 import 不在场＝上一行是抄来的字面串').toContain("from '../../shared/rollbackFacts'");
    expect(rs, '桌面 handler ⛔ 探针＝扩展壳记位置而桌面不记＝同一发两壳两脸').toContain('let rollback = probe_rollback(root)');
    expect(rs, '桌面成功那行 ⛔ 交 note').toContain('let note = rollback_note_of(&result)');
    expect(rs, '桌面回包缺 rollback 那颗＝契约 returns 说的东西交不出').toContain('"rollback": { "head": rollback.head, "dirty": rollback.dirty, "why": rollback.why }');
  });

  it('⑤ 说明书两处同文：契约 returns 与桌面注册表都点名 rollback 的形状（#124 那一族）', () => {
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json')) as { tools: Record<string, { returns?: string }> };
    const want = 'rollback:{head:string|null,dirty:boolean|null,why:string|null}';
    expect(contract.tools['sys.exec']?.returns ?? '', '契约没说回包带回退点＝agent 按说明书读不到').toContain(want);
    expect(read('src-tauri/src/mcpserver.rs'), '桌面注册表的 returns ⛔ 补＝第四份说明书（对账由 tauriMirror 逐字跑）').toContain(want);
  });
});
