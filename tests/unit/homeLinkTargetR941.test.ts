/** R941：≤360 档「‹ 首页」只剩箭头时本体 20×26，宽低于 24px 目标；用伪元素扩命中区，布局不占位。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R941：窄档首页角标目标尺寸', () => {
  it('≤360 媒体块给角标挂 inset:-4px 的空伪元素（20×26→28×34 命中区）', () => {
    const css = readFileSync(join(REPO, 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toMatch(/@media \(max-width: 360px\) \{[\s\S]*?\.home-link-exit::after[\s\S]*?inset: -4px;[\s\S]*?\n\}/);
  });
});
