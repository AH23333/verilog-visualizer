import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const panel = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');
const en = () => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

describe('R667ty：AI 服务下拉的三态提示', () => {
  it('运行中／未就绪／可切换各有真话，不再用一句「下一轮生效」糊住禁用态', () => {
    const s = panel();
    expect(s).toContain("? t('AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。')");
    expect(s).toContain("? t('AI 服务：还在读取可用后端…')");
    expect(s).toContain(": t('切换 AI 服务（下一轮生效）。')");
    expect(s).not.toContain('切换从下一轮生效');
  });

  it('三条英文词条齐全，旧词条退场', () => {
    const s = en();
    expect(s).toContain("'AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。': 'AI service: a run is in progress; switch after it finishes (the current run continues).'");
    expect(s).toContain("'AI 服务：还在读取可用后端…': 'AI service: still loading available backends…'");
    expect(s).toContain("'切换 AI 服务（下一轮生效）。': 'Switch AI service (applies next turn).'");
    expect(s).not.toContain('changes apply from the next turn');
  });
});
