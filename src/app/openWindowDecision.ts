/**
 * 批次⑭／§6-B：桌面壳"在哪一扇窗打开"那条臂——最近项目／打开文件夹／重开当前根**共用**这一颗
 * （决策取舍住 `shared/windowOpenMode.ts`，这里只编排"读档→（问）→记住→执行"，⛔ 各入口各写一套）。
 *
 * ⚠ 诚实回退（用户红线）：桌面壳的「本窗口打开」＝同窗换根，需 Rust 侧根交换机制
 * （`main.rs:466` 现注 project_dir 进程内不变；落地设计＝`docs/RUST_ROOT_SWAP_DESIGN_2026-11-04.md`）。
 * 落地前选中本窗＝**明示**「本窗口打开暂未支持，已在新窗口打开」再走新窗——
 * ⛔ 静默退化成新开标签、⛔ 假装"已在本窗口打开"。待根交换落地后接真（backlog §6-B）。
 *
 * ⚠ 文件那一颗键（`window.openFilesInNewWindow`）：桌面壳的"从外部开一扇文件窗"归 Rust spawn 路
 * （双击 .djs／命令行带参），TS 侧查无消费臂＝⛔ 在这里假接线；决策函数照管 kind='file'（单测在案），
 * 扩展壳那颗由 VS Code 宿主自家兑现。挂账见 backlog §6-B。
 */
import { t } from '../i18n';
import { bridgeReadAnyText, bridgeWriteTextFile, desktopInvoke } from '../lib/host/desktop';
import { showPickWithRemember, type QuickPickItem } from './quickInput/quickInputService';
import { loadWindowOpenModes } from './windowOpenModeReader';
import { decideOpenWindow, modeForRememberedChoice, setTopLevelJsonString, type OpenKind, type OpenWindowMode } from '../../shared/windowOpenMode';
import { findWindowOpenSpec } from '../../shared/hostConfig';

const SETTINGS_REL = '.vscode/settings.json';

export interface OpenProjectOutcome {
  /** 用户 Esc／点遮罩取消＝true＝⛔ 打开任何东西（询问框的取消＝这件事没发生，同 VS Code）。 */
  canceled: boolean;
  /** 诚实回退那句（选中"本窗口"而换根未落地时非空）。 */
  honest?: string;
  /** 「记住我的选择」没写成时宿主/盘那句（写成了＝undefined）。 */
  rememberWhy?: string;
}

/** 把档位写回 settings.json 顶层（保形编辑；档不在＝新建一颗）。
 *  两个读者：询问框勾「记住」＝`modeForRememberedChoice` 折出来的档；设置页＝用户直接挑的档。 */
export async function writeWindowMode(kind: OpenKind, mode: OpenWindowMode): Promise<string | undefined> {
  const spec = findWindowOpenSpec(kind);
  try {
    let text = '{}\n';
    try { text = (await bridgeReadAnyText(SETTINGS_REL)).content; } catch { /* 没那份档＝从空对象起 */ }
    await bridgeWriteTextFile(SETTINGS_REL, setTopLevelJsonString(text, spec.key, mode), true);
    return undefined;
  } catch (e) {
    return String((e as Error)?.message ?? e).slice(0, 120);
  }
}

/** 勾了「记住」＝把选择折成档位再写。 */
async function rememberWindowMode(kind: OpenKind, choice: 'newWindow' | 'currentWindow'): Promise<string | undefined> {
  return writeWindowMode(kind, modeForRememberedChoice(choice));
}

/**
 * 打开一颗工程根（`root` 省略＝宿主弹原生选择器，选完照决策走）。
 * 最近项目行／「打开工程文件夹…」／「在新窗口打开当前工程目录」／菜单 openProject／reopenProject 全走这一颗。
 */
export async function openProjectWindow(root?: string): Promise<OpenProjectOutcome> {
  const modes = await loadWindowOpenModes();
  let decision = decideOpenWindow(modes.folder);
  let remember = false;
  if (decision === 'ask') {
    const items: QuickPickItem[] = [
      { id: 'newWindow', label: t('在新窗口打开'), description: t('开一扇新窗装这份工程') },
      { id: 'currentWindow', label: t('在本窗口打开'), description: t('换掉当前窗口的工程根') },
    ];
    const res = await showPickWithRemember({
      title: root ? t('打开工程') : t('打开工程文件夹'),
      items, rememberLabel: t('记住我的选择，不再询问'), anchor: 'open-window-mode',
    });
    if (!res) return { canceled: true };                       // Esc／遮罩＝取消＝不打开
    decision = res.item.id === 'currentWindow' ? 'currentWindow' : 'newWindow';
    remember = res.remember;
  }
  const out: OpenProjectOutcome = { canceled: false };
  if (remember) out.rememberWhy = await rememberWindowMode('folder', decision as 'newWindow' | 'currentWindow');
  if (decision === 'currentWindow') {
    // 诚实回退：⛔ 假装换根成功——明示未支持，再走新窗（待 Rust 根交换落地后接真）。
    desktopInvoke('vvh_open_project', root ? { root } : {});
    out.honest = t('本窗口打开暂未支持（同窗换根待宿主侧落地），已在新窗口打开。');
    return out;
  }
  desktopInvoke('vvh_open_project', root ? { root } : {});
  return out;
}
