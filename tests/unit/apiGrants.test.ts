/**
 * 授权闸③ 的主人尺（R200 束2／#116 最后一半＋#130）。
 * 三件事各管一头：
 *  ① 夹具逐案同判（`shared/apiGrantsFixtures.json`＝TS 与 Rust 共用的那张表，Rust 侧见 `gates.rs`）；
 *  ② subject 词表**只有一颗主人**：schema 的 `propertyNames`、告警文案里的词表、两壳运行期真交回的那三颗字面量，
 *     全部与 `SUBJECTS` 对账——#130 那次坏就坏在四处各写一份，结果"照文档写的那颗永不生效、照真相写的那颗被说成非法"；
 *  ③ 折叠器⛔ 就地改传进来的在册集（主人只读入参，两壳各自拿自己的生效契约来问）。
 * 第四条是 R240／#116 余下半补的：
 *  ④ 坏档那句**告警本身**＝一颗共用尾巴（两种坏法同一句下落）＋那句里⛔ 许叫用户重启
 *     （两壳每一枪现读这份档：桌面 `gates::grants_effective`、扩展壳 `executeTool` 头上的 `freshGrants`）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  foldApiGrants, grantAllows, SUBJECTS, SUBJECT_UI, SUBJECT_AGENT, SUBJECT_DESKTOP, SUBJECT_VOCAB_HINT,
  GRANTS_FAIL_OPEN_TAIL,
} from '../../shared/apiGrants';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const FIXTURES = JSON.parse(read('shared/apiGrantsFixtures.json'));
const REAL_TOOL_IDS = Object.keys(
  JSON.parse(read('extension/api/vv-api.defaults.json')).tools as Record<string, unknown>,
);

function boundOf(text: string | null, ids: string[]) {
  return foldApiGrants(ids, text);
}

describe('① 夹具逐案同判（这张表 Rust 侧也吃，两壳语义⛔ 各折一套）', () => {
  const cases = FIXTURES.cases as Array<Record<string, never>>;
  it(`案数要≥ 12（少到这个数＝有人删了案子而⛔ 删描述，#130 那两颗反面哨兵就是不能被删的）`, () => {
    expect(cases.length).toBeGreaterThanOrEqual(12);
  });
  for (const c of cases) {
    it(`${c.name as string}`, () => {
      const ids = (c.useRealContract as boolean) ? REAL_TOOL_IDS : (c.toolIds as string[]);
      const got = boundOf((c.grantsText as string) ?? null, ids);
      const want = c.expect as Record<string, never>;
      expect(got.present).toBe(want.present as boolean);
      expect(got.active).toBe(want.active as boolean);
      // `bound` 缺席＝这颗案子不管白名单内容（只数告警/判定），⛔ 把"没写"读成"期望空表"
      if (want.bound !== undefined) {
        const wantBound = want.bound as unknown as Record<string, string[]>;
        expect(Object.keys(got.bound).sort()).toEqual(Object.keys(wantBound).sort());
        for (const k of Object.keys(wantBound)) expect(got.bound[k]).toEqual(wantBound[k]);
      }
      expect(got.notes.length, `告警颗数漂了：${JSON.stringify(got.notes)}`).toBe(want.noteCount as number);
      const joined = got.notes.join(' | ');
      for (const frag of (want.noteHas ?? []) as string[]) {
        expect(joined, `告警里⛔ 出现那句片段「${frag}」`).toContain(frag);
      }
      for (const v of (want.verdicts ?? []) as Array<Record<string, never>>) {
        expect(grantAllows(got, v.subject as string, v.tool as string)).toBe(v.allowed as boolean);
      }
    });
  }
});

describe('② subject 词表只许有一颗主人（#130 的防漂段）', () => {
  it('词表＝运行期真交回的那三颗身份，⛔ 多一颗少一颗都要在这里改', () => {
    expect(SUBJECTS).toEqual([SUBJECT_UI, SUBJECT_AGENT, SUBJECT_DESKTOP]);
    expect(SUBJECT_VOCAB_HINT).toBe('ui / agent / desktop');
  });
  it('扩展壳与桌面壳源码里的 subject 字面量⛔ 有一颗落在词表外', () => {
    // 传输层钉死身份的三处现读：扩展壳人面（dispatch）／扩展壳桥（mcpBridge）／桌面人面与桥（protocol・mcpserver）
    const spots: Array<[string, RegExp]> = [
      ['extension/src/dispatch.ts', /surface: 'rpc', subject: '(\w+)'/],
      ['extension/src/mcpBridge.ts', /subject: '(\w+)', interactive: false/],
      ['src-tauri/src/protocol.rs', /"desktop", "ui"/],
      ['src-tauri/src/mcpserver.rs', /"agent",\s*"mcp"/],
    ];
    for (const [file, re] of spots) {
      const src = read(file);
      const m = re.exec(src);
      expect(m, `${file} 里找不到那颗 subject 字面量＝那行形状变了，本条尺要跟着改（⛔ 让它静默不匹配）`).not.toBeNull();
      const lit = (m as RegExpExecArray)[1];
      if (lit) expect(SUBJECTS, `${file} 交的 subject「${lit}」⛔ 在词表里（词表与运行期又分家了）`).toContain(lit);
    }
  });
  it('vv-grants.schema 的 propertyNames 与词表逐字同源（编辑器里那句红线＝产品对用户说的话）', () => {
    const schema = JSON.parse(read('extension/schemas/vv-grants.schema.json'));
    const pattern: string = schema.properties.subjects.propertyNames.pattern;
    // 形状是 `^(a|b|c)$`：先取出括号里那串再切，⛔ 拿"抹掉首尾字符"糊（上一版就是这么把 '(ui' 读成一颗名字的）
    const inner = /^\^(?:\?:)?\((.+)\)\$$/.exec(pattern);
    expect(inner, `propertyNames 那颗 pattern 形状变了，本条尺要跟着改：${pattern}`).not.toBeNull();
    const names = (inner as RegExpExecArray)[1].split('|').map((s) => s.trim());
    expect(names.sort()).toEqual([...SUBJECTS].sort());
  });
});

describe('③ 主人只读入参（两壳各自拿自己的生效契约来问，⛔ 就地改）', () => {
  it('折叠一份带野名的档之后，传进去的在册集⛔ 被改过一个字', () => {
    const ids = [...REAL_TOOL_IDS];
    const before = ids.slice();
    const fold = foldApiGrants(ids, JSON.stringify({ subjects: { ui: 'b' }, profiles: { b: ['host.getConfig', 'fs.renames'] } }));
    expect(ids).toEqual(before);
    expect(fold.notes.length).toBe(1);
    // 反面哨兵：⛔ 把"整份拒绝"当处置——野名只点名，合法那条照绑（紧告警宽运行）
    expect(fold.active).toBe(true);
    expect(fold.bound.ui).toEqual(['host.getConfig', 'fs.renames']);
  });
  it('缺席与"在场但⛔ 绑任何人"是两种下落，present/active⛔ 混成一格', () => {
    expect(foldApiGrants(REAL_TOOL_IDS, null)).toMatchObject({ present: false, active: false });
    expect(foldApiGrants(REAL_TOOL_IDS, '{"subjects":{},"profiles":{}}')).toMatchObject({ present: true, active: true });
  });
});

describe('④ 坏档那句告警＝一颗句子＋一句生效时机（R240／#116 余下半）', () => {
  /** 两种坏法：整份⛔ 是 JSON ／ JSON 对但两张表缺一个。同一道闸的两种坏，下落只许说一次、也⛔ 漏说一次。 */
  const BAD: Array<[string, string]> = [['解析失败', '{ not-json'], ['形状不对', '{"subjects":{"ui":"reviewer"}}']];

  it('两份坏档共用**同一颗尾巴常量**（先前是其中一份只说"当作未设置"，读者⛔ 知道这道闸现在设不设防）', () => {
    for (const [tag, text] of BAD) {
      const got = foldApiGrants(REAL_TOOL_IDS, text);
      expect(got.notes.length, `${tag}：告警颗数漂了`).toBe(1);
      expect(got.notes[0].endsWith(GRANTS_FAIL_OPEN_TAIL), `${tag}：那句尾巴⛔ 是共用的那颗常量 → ${got.notes[0]}`).toBe(true);
    }
    expect(GRANTS_FAIL_OPEN_TAIL.length, '尾巴常量是空的＝上面两格⛔ 等于没比').toBeGreaterThan(12);
  });

  it('那句里⛔ 许叫用户重启（两壳每一枪现读这份档，改好即生效；"请重启"＝本仓卷首那条禁项）', () => {
    for (const [tag, text] of BAD) {
      const joined = foldApiGrants(REAL_TOOL_IDS, text).notes.join(' | ');
      expect(joined, `${tag} 的告警又叫人重启了：${joined}`).not.toMatch(/重启|重载|reload|restart|再开一次/i);
    }
  });

  it('尾巴要说清两件事：现在设不设防（fail-open 的落点）＋什么时候生效（⛔ 只说"当作未设置"）', () => {
    expect(GRANTS_FAIL_OPEN_TAIL).toContain('当作未设置');
    expect(GRANTS_FAIL_OPEN_TAIL).toContain('其余安全闸照旧');     // 说清"这道闸没了"⛔ 等于"全没了"
    expect(GRANTS_FAIL_OPEN_TAIL).toContain('改好即生效');
  });
  // ⚠ 跨语言那颗**逐字相等**归桌面一侧那把尺量（`gates.rs::grants_fail_open_sentence_is_the_ts_owner_verbatim`
  //   反向读这颗主人）——同一条相等⛔ 在这里再钉一遍：两把尺各按各的口径数同一族＝新格一红分不出维度（名册 725）。
});
