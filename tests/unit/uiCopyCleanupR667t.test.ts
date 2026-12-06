import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667t（c42）：首页解释性长文案清理。
 * 现象：源码/文档每张卡下重复「读入这份源码并编译出电路」；工作台两张卡各挂一段开发说明；
 * 页底再叠「设置来自…」＋根目录出处＋「文档与源码都来自工程目录…」三行——首页第一屏被注脚占满。
 * 修形：卡片只留标题；正常配置不再常驻出处句；根行只留路径；页底脚注撤掉；本地草稿废案已撤
 * 「只存本地」保留必要代价，不写长解释。
 */
describe('R667t 首页解释性文案清理', () => {
  const home = read('src/app/Home.tsx');
  const en = read('src/i18n/en.ts');
  const css = read('src/app/ide.css');

  it('卡片只留标题：card 不再吃 desc，也不再渲染 a.card .d', () => {
    expect(home).toContain('const card = (href: string, title: string, open?: IdeOpenDetail) => {');
    expect(home).not.toContain('desc: string');
    expect(home).not.toContain("<span className=\"d\">{desc}</span>");
    expect(home, '源码卡仍塞重复动作说明').not.toContain("t('读入这份源码并编译出电路')");
    expect(home, '文档卡仍塞重复动作说明').not.toContain("t('打开并编辑此电路文档')");
    expect(home, '工作台空白卡仍塞长说明').not.toContain("t('不带源码进场：空白电路画布，可使用另存通道')");
    expect(home, '本地草稿仍塞长说明').not.toContain("t('不连宿主桥");
  });

  it('首页脚注与正常配置出处不再常驻；异常仍有一条压缩提示', () => {
    expect(home, '页底「文档与源码都来自工程目录…」仍常驻').not.toContain('<footer>');
    expect(home, '正常配置仍念「设置来自」').not.toContain("t('设置来自");
    expect(home).toContain("if (c.sourceKind !== 'project-file') return '';");
    expect(home).toContain("if (ignored.length === 0 && !langIgnored) return '';");
    expect(home, '未识别设置仍要说得出，但压成一项行').toContain("t('有 {n} 项设置未识别（{k}），已用默认值'");
    expect(home, '普通根行只留路径').toContain("t('工程目录：{root}', { root })");
    expect(home, '启动时的出处注解已撤').not.toContain("launchedWith: t('启动时带的这颗目录')");
    expect(home, '上次挑的出处注解已撤').not.toContain("lastProject: t('上次挑的那颗')");
    expect(home, '本会话换根仍保留一句出处').toContain("swappedIn: t('本会话里换进来的那颗'),");
  });

  it('本地草稿废案已撤：入口、锚点与死文案都不再出现', () => {
    expect(home).not.toContain("card('doc.html#sb'");
    expect(home).not.toContain("t('本地草稿（只存本地）')");
    expect(en).not.toContain("'本地草稿（只存本地）':");
    expect(home, '空白目录仍摆「空白编译画布」').not.toContain("t('空白编译画布')");
  });

  it('大纲空态说实话：按「没开源码格／不在域／零 module」分脸', () => {
    const outline = read('src/app/OutlineView.tsx');
    expect(outline, '含糊的「暂无模块」已退役').not.toContain("t('暂无模块')");
    expect(outline).toContain("t('打开 .v 文件后，这里列出模块与端口。')");
    expect(outline).toContain("t('大纲只服务 Verilog 源码（.v/.sv/.vh）——这颗文件不在域内。')");
    expect(outline).toContain("t('这份文件里没有 module 声明。')");
    expect(en).toContain("'这份文件里没有 module 声明。': 'No module declarations in this file.'");
  });

  it('CSS：单标题卡收掉末行留白；卡片描述/页脚死规则已撤', () => {
    expect(css).toContain('.vv-welcome a.card b.t:last-child { margin-bottom: 0; }');
    expect(css).not.toContain('.vv-welcome a.card .d');
    expect(css).not.toContain('.vv-welcome footer');
  });

  it('新增英文词条在册', () => {
    for (const key of [
      '工程设置读取失败，已用默认值（{e}）',
      '有 {n} 项设置未识别（{k}），已用默认值',
      '界面语言设置未识别（{v}），已用中文',
      '工程目录里还没有 Verilog 源码。',
    ]) expect(en.includes(`'${key}':`), `en.ts 缺 ${key}`).toBe(true);
  });
});
