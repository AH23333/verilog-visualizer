import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const home = () => readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
const en = () => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

describe('R667tx：首页骨架/文件管理器忙碌文案', () => {
  it('初始化在途改念「正在初始化…」，回执后回原句', () => {
    const s = home();
    expect(s).toContain("initBusy ? t('正在初始化…') : t('初始化 .vv 骨架')");
  });

  it('文件管理器在途改念「正在打开文件夹…」', () => {
    const s = home();
    expect(s).toContain("revealDirBusy ? t('正在打开文件夹…') : t('在文件管理器里打开工程文件夹')");
  });

  it('英文词条齐全', () => {
    const s = en();
    expect(s).toContain("'正在初始化…': 'Initializing…'");
    expect(s).toContain("'正在打开文件夹…': 'Opening folder…'");
  });
});
