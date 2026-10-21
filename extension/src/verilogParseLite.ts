// 路径兼容桩（R164）：正本搬到 `shared/verilogParseLite.ts`——编译闭包引擎也要吃它，
// 而引擎⛔ 依赖 vscode ⇒ 两颗壳共用一份。旧路径不动，⛔ 第二份拷贝。
export * from '../../shared/verilogParseLite';
