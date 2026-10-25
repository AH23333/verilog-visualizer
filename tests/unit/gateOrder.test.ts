// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GATE_ORDER, gateChainSentence, auditGatePhrase } from '../../shared/gateOrder';
import { CODE_VERDICTS } from '../../shared/apiVerdicts';

/**
 * R231／#166：闸序名册＝**号 ↔ 那道闸 ↔ 拒它的码** 的一份主人。
 *
 * 为什么这颗尺⛔ 是自我复述：它比的是**四处真身**——名册那颗 JSON（`shared/gateOrder.json`）・
 * 渲染出的说明书（`docs/API_REFERENCE.md` 卷首）・审计那句里两颗号（同一份说明书）・
 * 桌面侧真发得出的码（`src-tauri/**` 的源码文本，另一半由 cargo 臂 `gate_order_codes_are_emitted_by_the_desktop` 吃同一颗档钉）。
 * 旧形状＝这条映射抄在三处散文里（`apiDoc.ts` 手写的「闸序（硬）」句・`CONFIG_PROTOCOL.md` §9.4・审计那句），
 * 谁漂了都没人红——#150（面向 agent 的话⛔ 抄第二遍数）那一族的**号-道**那一维。
 */
const doc = readFileSync('docs/API_REFERENCE.md', 'utf8');
const gen = readFileSync('extension/src/apiDoc.ts', 'utf8');
const chainLine = doc.split('\n').find((l) => l.includes('**闸序')) ?? '';
const auditLine = doc.split('\n').find((l) => l.includes('**审计**')) ?? '';

describe('R231／#166：闸序名册（号-道-码一份主人，四处真身同读一档）', () => {
  it('①名册⛔ 空转且形状对：≥5 道、key 唯一、只有最后一行不带行间连接符', () => {
    expect(GATE_ORDER.length, `名册现读 ${GATE_ORDER.length} 道（<5＝档被截了）`).toBeGreaterThanOrEqual(5);
    const keys = GATE_ORDER.map((r) => r.key);
    expect(new Set(keys).size, `key 重复：${keys.join('/')}`).toBe(keys.length);
    const seps = GATE_ORDER.map((r) => r.sep);
    expect(seps[seps.length - 1], '最后一行还带连接符＝那句结尾会拖一颗箭头').toBe('');
    expect(seps.slice(0, -1).every((s) => s.trim().length > 0), '中间某行⛔ 连接符＝两行会粘成一句').toBe(true);
    for (const r of GATE_ORDER) {
      expect(r.no.trim().length, `${r.key} 那颗号是空的`).toBeGreaterThan(0);
      expect(r.codes.length, `${r.key}⛔ 挂一颗码＝这颗尺对它瞎了`).toBeGreaterThan(0);
    }
  });

  it('②名册每行那颗码都住在码表主人里（`CODE_VERDICTS` 的键）——⛔ 第二本码表', () => {
    const owner = new Set(Object.keys(CODE_VERDICTS));
    for (const r of GATE_ORDER) {
      for (const c of r.codes) expect(owner.has(c), `${r.key}（${r.no}）挂的 ${c} 不在码表主人里`).toBe(true);
    }
  });

  it('③说明书那句按名册逐行出现，且号序⛔ 乱、⛔ 混进第五道（漂移闸的号另有一套，#127）', () => {
    expect(chainLine.length, '说明书卷首那句「闸序」不见了＝生成器改了，本闸射程要重数').toBeGreaterThan(40);
    let at = -1;
    for (const r of GATE_ORDER) {
      const next = chainLine.indexOf(`${r.no} ${r.label}`, at + 1);
      expect(next, `说明书那句里找不到「${r.no} ${r.label}」这一道（或它排到了前面）`).toBeGreaterThan(at);
      at = next;
    }
    expect(chainLine).not.toMatch(/[⑤⑥⑦⑧⑨⑩⑪⑫⑬]/);
    // 正件：渲染器交回的串与说明书那句里那一段**逐字相等**（⛔ 只比"包含"——漂一颗空格也要红）。
    expect(chainLine.trim(), '名册渲染出的串与生成物不逐字相等').toBe(`> ${gateChainSentence()}`);
  });

  it('④审计那句里两颗号由名册给（`subject`↔grants 那一道・`channel`↔surface 那道），#130 那颗分工⛔ 再靠手抄', () => {
    expect(auditLine.length, '说明书那句「审计」不见了').toBeGreaterThan(40);
    const found = [...auditLine.matchAll(/闸([①②③④])\s+(grants|surfaces) 按它放行/g)].map((m) => [m[1], m[2]]);
    expect(found.length, '审计那句里一颗"闸N …按它放行"都没现读到＝本闸瞎了（名册 485）').toBe(2);
    expect(found).toEqual([['③', 'grants'], ['②', 'surfaces']]);
    expect(auditLine).toContain(auditGatePhrase('grants'));
    expect(auditLine).toContain(auditGatePhrase('surface'));
  });

  it('⑤生成器⛔ 再手抄任何一道的名字（label 一律住名册；手写回来＝第二本账，#150 那一族）', () => {
    for (const r of GATE_ORDER) {
      expect(gen, `apiDoc.ts 里又出现了「${r.key}」那道的手写 label`).not.toContain(r.label);
    }
    // 反件自证：名册里确实有可被抓的 label（否则上面那条恒真）。
    expect(GATE_ORDER.some((r) => r.label.length > 8), 'label 全都很短＝⑤禁项⛔ 咬得到东西').toBe(true);
  });

  it('⑥桌面那头真吃**同一颗档**：`gates.rs` 里 `include_str!("../../shared/gateOrder.json")` 在场（⛔ 让 Rust 侧另抄一份）', () => {
    // ⚠ 为什么不是"TS 名册 ⇔ JSON 名册相等"：那颗是**恒真**的（TS 就是 import 那颗 JSON，
    //   任何 JSON 变异都⛔ 会让它红——名册 411 那一族）。真要证的边是"另一头有没有读者"。
    const rs = readFileSync('src-tauri/src/gates.rs', 'utf8');
    expect(rs, '桌面⛔ 读这颗名册＝号-道-码那三角只有 TS 一头有尺，Rust 漂了没人红').toContain(
      'include_str!("../../shared/gateOrder.json")');
  });
});
