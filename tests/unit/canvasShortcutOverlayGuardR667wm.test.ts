import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wm：画布全局键让路模态与可编辑区', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('keydown 首段同时挡原生输入、contenteditable、dialog/aria-modal', () => {
    const at = src.indexOf('const onKey = (e: KeyboardEvent) => {');
    const block = src.slice(at, at + 1000);
    expect(block).toContain("target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'");
    expect(block).toContain("target.closest?.('[contenteditable=\"true\"], [role=\"dialog\"], [aria-modal=\"true\"]')");
    expect(block).toContain("if (mod && k === 'a')");
  });
});
