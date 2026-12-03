import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripLegacyAssistantPreamble, searchableTextOfParts } from '../../src/app/aiLegacyText';

const INTRO = 'opencode 引擎驱动：工具回路与权限由 opencode 管理——项目内读写默认允许、项目外改动弹审批浮卡（仅这次/本会话/拒绝）；verilog 工具面经 MCP 桥常开挂载。会话长驻（sidecar 若重启＝上下文丢失，那会如实上屏）。';

describe('R667bt 旧会话开发自述显示层收口', () => {
  it('剥掉旧开场白＋模型读数＋现场随行，只留回答', () => {
    const old = `${INTRO}⚙ 本轮模型：vv-custom/bailu-2.7-free（换：面板模型框直接改，或设 VV_OPENCODE_MODEL）\n⚙ 现场随行：工程树 44 颗\nOK`;
    expect(stripLegacyAssistantPreamble(old)).toBe('OK');
  });

  it('没有现场随行行的旧消息也能剥净', () => {
    const old = `${INTRO}⚙ 本轮模型：vv-custom/bailu-2.7-free（换：面板模型框直接改，或设 VV_OPENCODE_MODEL）\nCTXOFF`;
    expect(stripLegacyAssistantPreamble(old)).toBe('CTXOFF');
  });

  it('c93 之后的干净消息原样保留', () => {
    const clean = 'PANEL4';
    expect(stripLegacyAssistantPreamble(clean)).toBe(clean);
  });

  it('回答正文里提到旧串但不以旧开场白开头时不碰', () => {
    const answer = '旧版会念 VV_OPENCODE_MODEL 和 sidecar，现在不会了。';
    expect(stripLegacyAssistantPreamble(answer)).toBe(answer);
  });

  it('以 opencode 引擎驱动开头但无旧环境变量名时不当历史垃圾', () => {
    const answer = `${INTRO}这是用户贴回来的原文。`;
    expect(stripLegacyAssistantPreamble(answer)).toBe(answer);
  });

  it('AIPanel 的助手 markdown 入口确实接了清洗器', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'AIPanel.tsx'), 'utf8');
    expect(src).toContain('preprocess={stripLegacyAssistantPreamble}');
  });

  it('会话搜索索引取清洗后的字，旧环境变量名不再可搜', () => {
    const old = `${INTRO}⚙ 本轮模型：vv-custom/bailu-2.7-free（换：面板模型框直接改，或设 VV_OPENCODE_MODEL）\n⚙ 现场随行：工程树 44 颗\nOK`;
    expect(searchableTextOfParts([{ type: 'text', text: old }])).toBe('OK');
    expect(searchableTextOfParts([{ type: 'text', text: '只回复 OK' }])).toBe('只回复 OK');
  });
});
