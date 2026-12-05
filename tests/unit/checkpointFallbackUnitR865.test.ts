import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

/** CSS 长度兜底：纯数字（0 除外）在 `max-height` 里是非法值，整条声明会被丢掉。 */
const UNITLESS_VAR_FALLBACK = /var\(--[A-Za-z0-9_-]+,\s*(?!0\s*\))\d+(?:\.\d+)?\s*\)/;

describe('R865 检查点名册 CSS 兜底帽补单位', () => {
  it('量不到坞高时的 max-height 兜底是 440px，不再是裸 440', () => {
    const m = src.match(/rowsMax === null \? 'var\(--ai-inbox-rows-max, ([^)]+)\)'/);
    expect(m?.[1]).toBe('440px');
    expect(src).not.toContain("'var(--ai-inbox-rows-max, 440)'");
  });

  it('CheckpointInbox 内不再有无单位长度兜底', () => {
    expect(src).not.toMatch(UNITLESS_VAR_FALLBACK);
  });

  it('纯数字兜底会被正则抓住（守卫生效，⛔ 空转）', () => {
    expect('maxHeight: var(--ai-inbox-rows-max, 440)').toMatch(UNITLESS_VAR_FALLBACK);
    expect('maxHeight: var(--ai-inbox-rows-max, 440px)').not.toMatch(UNITLESS_VAR_FALLBACK);
  });
});
