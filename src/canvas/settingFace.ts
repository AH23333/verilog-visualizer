/**
 * R589（H）：设置面枚举项的「脸」与「值」分家（纯函数，同 `checkpointFace.ts` 的分工规矩——
 * 单测⛔ import .tsx 组件档，判词必须住在 .ts 里真跑）。
 *
 * 立案原委：`SettingsPanel` 的 `Control()` enum 分支（源码 `:158` 那句 `if (spec.enumOf)` **不分 type**，
 * 所以 `verilogViz.language` 那颗虽然 `type:'string'` 也照样走下拉）把名册原值直接当文案：
 * `<option>{String(o)}</option>` ⇒ 用户看到的是裸码 `auto / zh-CN / en`，`auto` 到底跟谁还得去标签里猜。
 *
 * ⛔ 顺手全翻：另两处 `<option>`（窗口打开模式 `window.openFoldersInNewWindow`／`openFilesInNewWindow`
 * 的 `on/off/prompt`，与编辑器那族 `files.autoSave` 的 `off/onFocusChange/afterDelay`、`editor.wordWrap`
 * 的 `off/on`）**照旧念原码**——那些串就是 VS Code 自家设置界面与 settings.json 里的原词，翻成中文反而
 * 与官方文档对不上号（同「同名两义」那族纪律：⛔ 给同一颗键在两处起两张名）。
 * ⛔ 动 `value`：翻的只有文案，写回仍是名册原值（`validateVVWrite` 那头只认原码）。
 * ⛔ 把译文冻在模块常量（R584「不随档翻新」那族）：这颗在渲染期现算，换语言由 `LocaleLive` 即时翻新。
 */
import { t } from '../i18n';

/** 只有自家 `verilogViz.language` 有「人话脸」；其余键＝原码即脸（上面那段边界）。 */
export function enumFace(key: string, value: string): string {
  if (key !== 'language') return value;
  if (value === 'auto') return t('自动（跟随宿主）');
  if (value === 'zh-CN') return t('简体中文 (zh-CN)');
  if (value === 'en') return t('English (en)');
  return value;   // 名册外冒出来的值（旧档写歪／宿主塞的）⛔ 编脸——照实念原码
}
