/**
 * R415／W4 前半→R416 扩全：编辑器红线那一格的**落点**判据（`src/lib/configMarks.ts`）。
 *
 * 这颗文件为什么存在：桌面壳的配置档此前没人画线——扩展壳那侧交给 VS Code 的
 * `jsonValidation`（schema 住 `extension/schemas/`），而 R175 那颗事故已经把一句话钉在仓库里：
 * 「编辑器里那句红线就是产品对用户说的话」。桌面这边如果另拿静态 schema 当判据，说的就是
 * 一份**从没被任何验证器跑过**的说明书（`contractSchemas.test.ts` 文件头自己写着本机⛔ ajv），
 * 而真正管用的是运行期那批主人（api/grants 那对 fold；层表的 bindings_chain／doc_role_of）。
 * 所以判据＝宿主交回的句子，本档只答"挂到哪一行、多严重"。
 *
 * ⚠ 射程（⛔ 读成"真机画面上有红线"）：这里验的是**映射逻辑**（句子→行／严重度），
 * 走的是 `shared/apiOverlay.ts`／`shared/apiGrants.ts` 那两颗**真主人**折出来的真句子
 * （⛔ 手抄告警文案——抄一份＝第二份说明书，#124/#153 那一族）；上屏那一维由
 * `tests/unit/ideShell.test.ts` 的 R415/R416 格钉接线＋`tests/r402-open-doc-gate.cjs` 的活闸腿验。
 * 宿主那侧同一副判据的真值归 cargo `protocol.rs::check_config_text_speaks_the_runtime_judge_and_touches_no_disk`
 * ＋`check_config_text_judges_the_layer_table_and_the_declaration_doc`。
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { foldApiOverlay } from '../../shared/apiOverlay';
import { foldApiGrants } from '../../shared/apiGrants';
import { isReadonlyConfigDoc, isCheckableConfigDoc, noteToLine, notesToMarks, type ConfigNote } from '../../src/lib/configMarks';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const defaults = JSON.parse(read('extension/api/vv-api.defaults.json'));
const N = (message: string, error: boolean): ConfigNote => ({ message, error });

describe('① 域界两副＝各照运行期主人的形状（R415 收根／R416 层表逐层）', () => {
  it('只读三名：`.vv` 族根上那几颗认得（含反斜杠形与大小写形——两壳的路径写法本就不同）', () => {
    for (const rel of ['.vv/api.json', '.vv/api.grants.json', '.vv/project.json', '.vv\\api.json', '.VV/API.JSON']) {
      expect(isReadonlyConfigDoc(rel), `应当呈只读脸：${rel}`).toBe(true);
      expect(isCheckableConfigDoc(rel), `应当在红线腿排队：${rel}`).toBe(true);
    }
  });
  it('层表按**末段名**认（任意一层一张——bindings_chain／doc_role_of 逐层各读各的那张）', () => {
    for (const rel of ['.verilogviz.json', 'sub/.verilogviz.json', 'a\\b\\.verilogviz.json', 'SUB/.VerilogViz.JSON']) {
      expect(isCheckableConfigDoc(rel), `任意层的层表都要画线：${rel}`).toBe(true);
      expect(isReadonlyConfigDoc(rel), `层表可编辑（"保存前校验"正主）⛔ 只读脸：${rel}`).toBe(false);
    }
  });
  it('⛔ 域外的档（尤其：`.vv` 族子层里同名的那颗——运行期只 join 工程根那一份）', () => {
    for (const rel of [
      'sub/.vv/api.json', 'x.vv/api.json', 'api.json', '.vv/api.json5',
      'sub/.vv/project.json', 'top.v', 'demo.djs', '.vv/logs/compile.log', 'verilogviz.json',
    ]) {
      expect(isCheckableConfigDoc(rel), `不该来这条腿排队：${rel}`).toBe(false);
      expect(isReadonlyConfigDoc(rel), `不该呈只读脸：${rel}`).toBe(false);
    }
  });
});

describe('② 一句告警挂到哪一行：拿句里点名的那颗去正文里找第一处提到它的行', () => {
  it('正件：真主人折出来的那句（野顶层字段）落在它点名的那一行', () => {
    const text = ['{', '  "surfacesGlobal": { "rpc": true },', '  "ghostKey": 1', '}'].join('\n');
    const fold = foldApiOverlay(defaults, text);
    expect(fold.rejects.length, `夹具应当被真主人点一颗名：${JSON.stringify(fold.rejects)}`).toBeGreaterThan(0);
    const note = fold.rejects.find((n) => n.includes('ghostKey'));
    expect(note, `真主人那句要认得这颗野字段：${JSON.stringify(fold.rejects)}`).toBeTruthy();
    expect(noteToLine(text, note as string), '红线要挂在「ghostKey」那一行，⛔ 挂在文件头上').toBe(3);
  });
  it('反向那一格：同一句名字而⛔ 正文里有（改完行删掉了／那是默认账的名字）＝挂第 1 行而⛔ 编一个像模像样的行号', () => {
    const text = '{\n  "surfacesGlobal": { "rpc": true }\n}';
    expect(noteToLine(text, '忽略（⛔ 整份拒绝）：顶层字段「disappearedKey」本层⛔ 认得'), '找不到就交第 1 行＝假精确比"挂在头上"更误导人').toBe(1);
    // 这句压根没点名（固有属性那一族整份拒的句子只列一颗工具 id 时也常不带「」）
    expect(noteToLine(text, 'api.json 解析失败：沿用默认账')).toBe(1);
  });
  it('正件那一族：裸的带点 id（`未知工具 fs.foo…` 那句没带「」）也挂得中——首版只会挂第 1 行＝六十行档里说"你错在这儿"而手指在顶上', () => {
    const text = ['{', '  "tools": {', '    "fs.readSource": { "surfaces": ["rpc"] },', '    "fs.foo": {}', '  }', '}'].join('\n');
    const fold = foldApiOverlay(defaults, text);
    const note = fold.rejects.find((n) => n.includes('fs.foo'));
    expect(note, `真主人要认得那颗野工具 id：${JSON.stringify(fold.rejects)}`).toBeTruthy();
    expect(noteToLine(text, note as string), '挂「fs.foo」那一行（第 4 行），⛔ 挂第 1 行').toBe(4);
    // 同一句里若还点了别的名字，取**最长那颗**（那句真正在指的是它，不是顺带提到的短名字）
    const ghost = '{\n  "subjects": { "mcp": "p1" },\n  "profiles": { "p1": ["fs.readSource", "no.such.tool"] }\n}';
    const g = foldApiGrants(Object.keys(defaults.tools), ghost);
    const gNote = g.notes.find((n) => n.includes('no.such.tool'));
    expect(gNote, `grants 的主人要认得那颗野 id：${JSON.stringify(g.notes)}`).toBeTruthy();
    expect(noteToLine(ghost, gNote as string), '「p1」在两行都在，该挂的是那颗野 id 自己').toBe(3);
  });
  it('同一处出现多次＝取第一处（两处都该亮而⛔ 只钉得中一颗，行号取最靠前那颗）', () => {
    const text = '{\n "a": 1,\n "dup": 2,\n "dup": 3\n}';
    expect(noteToLine(text, '忽略：字段「dup」')).toBe(3);
  });
});

describe('③ 严重度＝宿主回执每句自带的（R416 起 per-note；#153 那一族：按上屏文案认形状＝改一句人就瞎）', () => {
  it('逐字相同的两句，各自那颗 `error` 翻一下＝颜色跟着翻；⛔ 是句子决定颜色', () => {
    const text = '{\n  "broken": 1\n}\n';
    const notes = [N('忽略：顶层字段「broken」本层⛔ 认得', false), N('api.json 解析失败：沿用默认账', true)];
    const marks = notesToMarks(text, notes);
    expect(marks[0].error, '那句 error=false ⇒ 告警级').toBe(false);
    expect(marks[1].error, '那句 error=true ⇒ 不会生效，⛔ 用黄色糊过去').toBe(true);
    expect(marks.map((m) => m.message), '句子原样带过去（这里⛔ 改措辞）').toEqual(notes.map((n) => n.message));
  });
  it('正主场景（R416 演进的那一格）：同一张层表一段坏形（红）＋一个角色词打错（黄）同帧共存、各挂各的行', () => {
    const text = ['{', '  "bindings": "not-a-table",', '  "roles": { "a.djs": "Circuit", "b.djs": "part" }', '}'].join('\n');
    const notes = [N('「bindings」段要一张 {"宿主::实例": "部件"} 的对象表：这形状读侧整段当没有', true), N('roles 里「a.djs」的值「Circuit」不在 part/circuit 词表里：运行期按缺省 part 落', false)];
    const marks = notesToMarks(text, notes);
    expect(marks.length, '一句一颗 mark').toBe(2);
    expect(marks[0], '段坏＝红，挂在 bindings 那一行').toMatchObject({ line: 2, error: true });
    expect(marks[1], '词错＝黄，挂在点名那颗的行').toMatchObject({ line: 3, error: false });
  });
  it('颗数与落点：一颗 note 一颗 mark，宽度＝那一行的字符数（Monaco 的列 1 起且 endColumn>column）', () => {
    const text = '{\n  "x": 1,\n  "y": 2\n}';
    const marks = notesToMarks(text, [N('点「y」这颗', false), N('点「x」这颗', true)]);
    expect(marks.length).toBe(2);
    expect(marks.map((m) => m.line), '按句子给的顺序、各挂各的行（正文第 1 行是那颗 `{`）').toEqual([3, 2]);
    for (const m of marks) {
      expect(m.column).toBe(1);
      expect(m.endColumn, '整行高亮，且⛔ 出现 endColumn<=column（Monaco 会丢那颗 range）').toBeGreaterThan(m.column);
    }
    // 空行那格（正文只有"{"一颗字都没有的行也要能挂线）
    expect(notesToMarks('\n', [N('没说名字的一句', true)])[0].endColumn, '空行⇒至少 2＝列范围⛔ 塌成零宽').toBe(2);
  });
});

describe('④ 判据⛔ 在这颗档里长第二份（一份说明书纪律）', () => {
  it('configMarks.ts 只搬句子与行号：⛔ 出现 fold 的词表／字段名／码表', () => {
    const own = read('src/lib/configMarks.ts');
    for (const vocab of ['OVERLAY_TOP_KEYS', 'surfacesGlobal', 'INTRINSIC', 'GRANTS_FAIL_OPEN_TAIL', 'entriesOf']) {
      expect(own.includes(vocab), `抄了运行期那侧的词表＝第二份说明书（漂移归这几颗主人的成对尺管）：${vocab}`).toBe(false);
    }
    // 反钉首版那个"末段匹配"的形状：`.vv` 族域界一旦漂回 ends_with／(^|/)，子层同名那颗又会吃到假告警
    expect(own.includes('(^|\\/)'), `域界回潮成"末段匹配"＝对运行期不看的档画线`).toBe(false);
  });
  it('正件对照：grants 那侧的真句子也走得通同一颗落点机械（两颗 fold 共用本档，⛔ 两条腿各写一份）', () => {
    const ids = Object.keys(defaults.tools);
    const text = '{\n  "subjects": { "mcp": "p1" },\n  "profiles": { "p1": ["no.such.tool"] }\n}';
    const g = foldApiGrants(ids, text);
    expect(g.active, '合法形状＝那道闸是活的（⛔ 把"有句话要说"判成"整道闸不存在"）').toBe(true);
    const note = g.notes.find((n) => n.includes('no.such.tool'));
    expect(note, `grants 的主人要认得那颗野 id：${JSON.stringify(g.notes)}`).toBeTruthy();
    expect(noteToLine(text, note as string), '野 id 那颗挂它自己那一行').toBe(3);
  });
});
