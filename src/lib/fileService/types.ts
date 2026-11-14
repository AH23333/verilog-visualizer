/**
 * fileService 抽象层的接口面（#202 R365 四切最后一颗）：方法按**现有桥集**定——每颗方法对应
 * desktop.ts 一条既有臂（逐颗对照表＝index.ts 头注的名册随行段），⛔ 在这层发明宿主没有的能力。
 * 回包形状直接 `import type` 自 `../host/desktop`：那些命名 interface 是 vscodeShell「前端调用表」
 * 那把尺的抽取单元，也⛔ 在这里复刻第二份形状（#147/#154 那族"两套真值"就是这么长回来的）。
 * 调查在案：宿主没有 `exists`/`stat` 一类的桥——同名探测走 childrenOf（externalDrop 先例），⛔ 凭空补位。
 */
import type {
  AnyTextBody,
  ChildrenList,
  CopyReceipt,
  CreateFileReceipt,
  CreateFolderReceipt,
  DeleteReceipt,
  RenameReceipt,
  SourceBody,
  WriteReceipt,
} from '../host/desktop';

/**
 * provider 身份。与 host.ts 的 `HostId`（'vscode'|'browser'）**不是同一颗尺**：那颗分的是统一调用层
 * 的宿主档（两壳在它眼里同属 'vscode' 档），这颗分的是**文件桥覆盖面**——桌面全量 vs 扩展壳在册
 * 22 颗（dispatch.ts RPC_METHODS；分岔合同＝capabilities.ts 的 PROVIDER_CAPS）。
 */
export type FileProviderId = 'tauri' | 'vscode';

/**
 * 文件族统一接口。两 provider 的**委托面**同一套（前端调用点只有 desktop.ts 一处＝R161 名册纪律），
 * 壳间真正分的是宿主实现覆盖面——那份分岔记在 capabilities.ts，⛔ 拿"方法在场"当"该壳可用"的承诺。
 */
export interface IFileService {
  /** provider 身份（resolve 回包要能对账"选了谁"——host.ts ProjectHost.id 同款形）。 */
  readonly id: FileProviderId;
  /** 读一份**编译域**源码正文（桥 readSource）：越界/缺档/超帽宿主抛，⛔ 回空串。 */
  readText(path: string): Promise<SourceBody>;
  /** 批量读源一枪 N 颗（桥 readSources）：failed/缺席折 null＝与 readText 抛同款下落（⛔ 整批毙）。 */
  readTexts(paths: string[]): Promise<Map<string, string | null>>;
  /** 任意文本读（桥 readAnyText）：readSource 域外扩展名（.json/Cargo.toml 等）；二进制宿主拒／2MB 帽。 */
  readAnyText(path: string): Promise<AnyTextBody>;
  /** 懒加载一目录的直接子层（桥 childrenOf，path=''＝工程根）：列示全量——排除集闸在消费端（quickOpen walk）。 */
  childrenOf(path: string): Promise<ChildrenList>;
  /** 整段正文写进工程内一档（桥 writeTextFile）：六道拒单＋写前快照网，回包带落点/字节/是否新建/版号。 */
  writeText(path: string, content: string, overwrite?: boolean): Promise<WriteReceipt>;
  /** 工程内改档/改夹名（桥 renamePath）：to 已在＝拒；改 .djs 时绑定表随档走，⛔ 留孤儿表。 */
  renamePath(from: string, to: string): Promise<RenameReceipt>;
  /** 字节复制（桥 copyPath）：无扩展名限制，目录整夹递归；overwrite 缺席＝目标已在即拒（⛔ merge）。 */
  copyPath(from: string, to: string, overwrite?: boolean): Promise<CopyReceipt>;
  /** 新建一颗工程内空档（桥 createFile）：射程＝writeTextFile 同一张白名单；已存在＝拒（覆盖走 writeText）。 */
  createFile(path: string, content?: string): Promise<CreateFileReceipt>;
  /** 新建一层目录（桥 createFolder）：缺的中间层一起补；重跑同一枪 ok（mkdir -p 式——VS Code 语义）。 */
  createFolder(path: string): Promise<CreateFolderReceipt>;
  /** 删一颗档/一层目录（桥 deletePath）：目录＝整树先进快照网再摘；删 .djs 时绑定表同步清干净。 */
  deletePath(path: string): Promise<DeleteReceipt>;
}
