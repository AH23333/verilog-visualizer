/**
 * 「在册开放项 − 队列列出项＝空」那颗对账尺（#133 的处方，R258 落地）。
 * 病根（现读在案）：§8AA 那条重排过的队列逐颗列了十来项，却漏了两颗开放项（#120 与 §4#2 下半颗）——
 * 而那颗漏法不是打字错，是**队列一直是人写的、⛔ 谁去数过**。同批还翻出三颗 stale-open 的任务
 * （#153／#146／#136：文档早已写"结案"，任务表⛔ 跟着翻牌）＝同一个洞的另一头：读者拿队列/任务表当全集。
 * 判据按**颗名差集**写，⛔ 按"这行提没提到某个形状"（名册 467 那一族）；正本＝`tests/_openItems.json`。
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const REPO = path.resolve(__dirname, '..', '..');
const DOC = 'docs/PRODUCT_FORM_AND_HANDOFF.md';
type Row = { id: string; state: string; title: string; owner: string; closedIn?: string };
const roster = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/_openItems.json'), 'utf8')) as { items: Row[] };
const doc = fs.readFileSync(path.join(REPO, DOC), 'utf8').split('\n');

/** 最新那条队列行（形如 `- **队列现读（下一刀）**：…`，也收历史变体 `- **下一刀（现读队列）**：…`）。 */
function latestQueue(): { line: string; at: number } {
  const re = /^- \*\*(?:队列现读（下一刀）|下一刀（现读队列）)\*\*：/;
  for (let i = doc.length - 1; i >= 0; i--) {
    if (re.test(doc[i])) return { line: doc[i], at: i };
  }
  return { line: '', at: -1 };
}
const q = latestQueue();
const queueIds = [...new Set((q.line.match(/#\d+/g) ?? []))];
const openIds = roster.items.filter((r) => r.state === 'open').map((r) => r.id);
const lastSection = doc.reduce((acc, l, i) => (/^## 8/.test(l) ? i : acc), -1);

/**
 * 结案宣告的**正本＝`docs/CHANGELOG.md` 的批次标题行**（`## … — R2NN（#N 结案…）`）。
 * ⛔ 吃 PRODUCT_FORM 的队列短语：R246（§8CM）就是把队列行短语「审计日档自动裁尾」当成 #129 的正文判过一次案，
 * R247 现读 8AB 原句才推翻——同名两事按**登记原句**判，队列那颗号只说"排过了"，⛔ 说"结没结"。
 * 一颗号后面那段（到下一颗号或行尾）里出现结案／全收／收官／销名＝那颗号在这一批被宣布结案。
 */
const changelog = fs.readFileSync(path.join(REPO, 'docs/CHANGELOG.md'), 'utf8').split('\n');
const headingLines = changelog.filter((l) => /^## /.test(l));
const headingBatches = new Set(headingLines.flatMap((l) => l.match(/R\d+/g) ?? []));
const mentionedBatches = new Set(changelog.join('\n').match(/R\d+/g) ?? []);
// R285 预演注：曾把宣称扫描扩到条目正文——dry-run 实测 48 处正文"宣称"几乎全是否定/归属句（"剩一维没收口""归他跑"），
// 尺读不动人话＝#161 这一维的可行性结论（能自动化的是标题级＋名册⇄队列两处；正文真伪归人工逐批）。标题级保留＋否定前缀（下）。
const CLAIM_RE = /(?<![⛔未仍])(结案|全收|收官|销名)/;   // R285/#161 第一步：否定前缀排除（⛔ 结案/未结案/仍收…＝假宣称——预演实测两处全这族）
/** `#N` → 宣布它结案的那几批号。 */
const closureClaims = (() => {
  const out = new Map<string, string[]>();
  // R285 预演注：曾把宣称扫扩到条目正文——dry-run 实测 48 处正文"宣称"几乎全是否定/归属句（"剩一维没收口""归他跑"），
  // 尺读不动人话＝#161 这一维可行性结论：能自动化的只有标题级＋名册⇄队列两处，正文真伪归人工逐批。正文扫已撤、标题级＋否定前缀保留。
  for (const line of headingLines) {
    const batch = (line.match(/R\d+/g) ?? ['?'])[0];
    const hits: Array<{ at: number; id: string }> = [];
    for (const m of line.matchAll(/#\d+/g)) hits.push({ at: m.index, id: m[0] });
    hits.forEach((h, i) => {
      const window = line.slice(h.at + h.id.length, i + 1 < hits.length ? hits[i + 1].at : line.length);
      if (CLAIM_RE.test(window)) out.set(h.id, [...(out.get(h.id) ?? []), batch]);
    });
  }
  return out;
})();

describe('在册开放项 ⇄ 交接档队列（#133）：两处只改一处必红', () => {
  it('① 名册自证：字段齐／id 唯一／state 词表／closed 必带批次号／open 子集⛔ 空转', () => {
    expect(roster.items.length, '名册空转＝这把尺瞎了').toBeGreaterThanOrEqual(10);
    const dup = roster.items.map((r) => r.id).filter((v, i, a) => a.indexOf(v) !== i);
    expect(dup, '名册里有重复颗名').toEqual([]);
    for (const r of roster.items) {
      expect(r.id, `颗名形状不对：${JSON.stringify(r.id)}`).toMatch(/^#\d+$/);
      expect(['open', 'closed'], `${r.id} 的 state 在词表外：${r.state}`).toContain(r.state);
      expect((r.title ?? '').trim().length, `${r.id} ⛔ 一句话＝读者查不出这颗在说什么`).toBeGreaterThan(4);
      expect((r.owner ?? '').trim().length, `${r.id} ⛔ 出处（在册⛔ 可达：光有号⛔ 说得出它住在哪儿）`).toBeGreaterThan(3);
      expect(r.owner, `${r.id} 的出处⛔ 写行号（行号会漂，R240 那颗 BOM 指针就是这么烂掉的）`).not.toMatch(/：?\s*\d{2,}\s*行/);
      if (r.state === 'closed') expect((r.closedIn ?? '').trim().length, `${r.id} 说已结却没写哪一批结的`).toBeGreaterThan(0);
    }
    // R449（清空队列批）：常设两颗（人工核纪律＋口径本体）清账归卷后，下限 ≥2 那道门退役。原门的
    // 错误消息本就写了这形态：「要么真清账了（那队列那行得明说）」——开放项＝0 只有在最新队列行
    // 明说清账时才合法；没说破＝名册被写坏（state 全灭）的嫌疑。第三颗常设项再落地时，>0 支的下限要回来对表。
    if (openIds.length === 0) {
      expect(q.line, '开放项为 0 而最新队列行没明说清账——要么名册被写坏（state 全灭），要么真清账了却没在队列行落字').toMatch(/清账|清空队列/);
    } else {
      expect(openIds.length, '开放项颗数（>0）＝名册现读；这颗下限只防「全灭没说破」，排队面由 ② 钉').toBeGreaterThanOrEqual(1);
    }
  });

  it('② 正向差集：每颗在册开放项都要在最新那条队列里（#133 那颗病：开放项⛔ 排队＝读者当它已结）', () => {
    expect(q.at, '交接档里找不到队列行＝这档换了写法要同改这把尺').toBeGreaterThan(-1);
    const missing = openIds.filter((id) => !queueIds.includes(id));
    expect(missing, `在册开放项没进队列：${missing.join(' ')}`).toEqual([]);
  });

  it('③ 反向差集：队列点到的每颗都要在册且仍开放（幽灵＝手滑写错号；回潮＝已结的又被排进队）', () => {
    const byId = new Map(roster.items.map((r) => [r.id, r]));
    const ghost = queueIds.filter((id) => !byId.has(id));
    const back = queueIds.filter((id) => byId.has(id) && byId.get(id)!.state !== 'open');
    expect(ghost, `队列里有名册查无的号（打错／名册漏登记）：${ghost.join(' ')}`).toEqual([]);
    expect(back, `队列把已结的颗又排了一遍（回潮）：${back.join(' ')}`).toEqual([]);
  });

  it('④ 队列行要跟着最新一节走，且两处颗数相等（新节忘带队列＝这把尺会读到过期那条）', () => {
    expect(lastSection, '交接档找不到 `## 8xx` 节锚＝本尺瞎了').toBeGreaterThan(-1);
    expect(q.at, `队列行⛔ 在最后一节（第 ${lastSection + 1} 行）之内＝最新那节没带队列，读者会拿旧那条当现状`).toBeGreaterThan(lastSection);
    expect(queueIds.length, `队列点到的号（${queueIds.length}）与开放项颗数（${openIds.length}）不等＝两处各写各的`).toBe(openIds.length);
  });

  it('⑤ 在册标 open 的颗⛔ 允许 CHANGELOG 标题已宣布它结案（stale-open：名册的 state 抄自任务表，任务表自己就会过期）', () => {
    const stale = openIds.filter((id) => closureClaims.has(id));
    expect(
      stale,
      `正文早已翻牌、名册还当它开放：${stale.map((id) => `${id}（${closureClaims.get(id)!.join('／')} 标题宣布结案）`).join(' ')}＝读者照队列开工去做一件已经做完的事`,
    ).toEqual([]);
  });

  it('⑥ `closedIn` 要追得到账：那颗批次号⛔ 在 CHANGELOG 里造出来（至少一颗是标题号＝哪一批结的正账；其余号至少要在档上被提过）', () => {
    for (const r of roster.items.filter((x) => x.state === 'closed')) {
      const tokens = (r.closedIn ?? '').match(/R\d+/g) ?? [];
      expect(tokens.length, `${r.id} 的 closedIn「${r.closedIn}」里没有一颗批次号＝追不到账`).toBeGreaterThan(0);
      const real = tokens.filter((b) => headingBatches.has(b));
      expect(real.length, `${r.id} 说结于 ${tokens.join('／')}，可 CHANGELOG 没有一颗那样的批次标题`).toBeGreaterThan(0);
      const ghost = tokens.filter((b) => !mentionedBatches.has(b));
      expect(ghost, `${r.id} 的 closedIn 点了名册⛔ 提过的批次号（编造／接盘改号漏了）：${ghost.join(' ')}`).toEqual([]);
    }
  });
});
