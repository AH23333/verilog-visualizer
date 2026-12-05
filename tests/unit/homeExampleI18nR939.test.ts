/** R939：英文首页「Example circuits」列表仍整排中文——题与说明直接吃 shared/examples.ts 原文，没走 t()。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EN } from '../../src/i18n/en';
import { SHARED_VOCAB } from '../../src/i18n';
import { VERILOG_EXAMPLES } from '../../shared/examples';

const REPO = join(__dirname, '..', '..');

describe('R939：Home 示例画廊英文化', () => {
  it('① 题与说明逐颗有英文项，并登记为动态键（免孤儿闸）', () => {
    for (const e of VERILOG_EXAMPLES) {
      expect(EN[e.title], `${e.fileName} 题缺英文`).toBeTruthy();
      expect(EN[e.description], `${e.fileName} 说明缺英文`).toBeTruthy();
      expect(SHARED_VOCAB.has(e.title), `${e.title} 未登记动态键`).toBe(true);
      expect(SHARED_VOCAB.has(e.description), `${e.fileName} 说明未登记动态键`).toBe(true);
    }
  });

  it('② Home 渲染点题/说明都过 t()，短名从译后题裁括注', () => {
    const src = readFileSync(join(REPO, 'src/app/Home.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain('title={`${t(e.title)} · ${t(e.description)}`}');
    expect(src).toContain('{shortExampleTitle(t(e.title))}');
    expect(src, '旧形裸原文回潮').not.toContain('title={`${e.title} · ${e.description}`}');
  });
});
