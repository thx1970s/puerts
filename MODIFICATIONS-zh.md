# 本 fork 的修改说明

[English](MODIFICATIONS.md) | [中文](MODIFICATIONS-zh.md)

本分支是 [Tencent/puerts](https://github.com/Tencent/puerts) 的插件根目录修改版
fork，针对 Unreal Engine 5.9 适配，为 ModularStudio 项目维护。它不是腾讯官方发行版，也不代表腾讯背书。

## 署名与许可

保留原始 Puerts `LICENSE` 及版权声明不变。Puerts 采用 BSD 3-Clause 许可，
第三方组件及其许可见 `LICENSE`。再分发源码或二进制副本时，请保留 `LICENSE`、
原版权头以及其中的第三方声明。不得使用 Tencent 或 Puerts 的名义暗示本 fork 获得其背书。

V8 是独立项目，采用其自身的 BSD 风格许可及声明。本 fork 在
`ThirdParty/v8_9.4.146.24` 随仓库再分发预编译 Win64 V8 库（通过 Git LFS 存储）；
V8 许可文本保存在同目录的 `LICENSE.v8`。再分发本 fork 或静态链接 V8 的二进制
（Win64 Game 目标会静态链接）时，请按发行物要求保留 V8 的版权与许可声明。

## 相对上游的改动

- 分支根目录直接是 Unreal 插件（`Puerts.uplugin`、`Source/`、`Content/` 等），
  不是上游 monorepo 下的 `unreal/Puerts` 子目录；此分支不包含插件之外的 Unreal/Unity 源码。
- V8 以预编译 Win64 头文件和库的形式放在 `ThirdParty/v8_9.4.146.24`（Git LFS）；
  `Source/JsEnv/JsEnv.Build.cs` 直接从插件内解析 `Inc` 与 `Lib`，不需要机器缓存或安装器。
  V8 动态库用于 Editor 运行时；Game 目标静态链接 `wee8.lib`。
- `Source/JsEnv/Private/DefaultJSModuleLoader.cpp` 接受绝对 `ScriptRoot`，供项目脚本宿主使用。
- `Source/DeclarationGenerator` 将生成的声明写入项目工作区
  `<ProjectDir>/Scripts/Typing`（包括模板绑定的 `Typing/cpp/index.d.ts`），不再复制到项目根目录。
- `Source/Puerts/Public/PuertsScriptSubsystem.h` 增加 `UPuertsScriptSubsystem`：
  一个持有 `FJsEnv`、启动 `Main` 并在编辑器中热重载生成 JS 的 `UGameInstanceSubsystem`。
  `Puerts` 模块加载阶段改为 `Default`。
- `Source/Puerts/Puerts.Build.cs` 用 `Resources/` 下的受控模板生成项目根目录的
  `ModularStudio.code-workspace`。在 UBT 生成工程文件期间，它还会初始化项目的
  `Scripts/` 工作区：缺少 `node_modules` 或锁状态过期时运行 `npm ci`；
  `Scripts/JavaScript/Main.js` 缺失或旧于 TS 源码、配置、复制运行时则运行
  `npm run build`。它有意不把生成的 JS 逐文件枚举进 UBT receipt：
  逐文件登记会导致每新增一个 TS 模块都必须重新生成工程。
- C# Unreal Header Tool 插件从 `CSharpParamDefaultValueMetas` 改名为 `PuertsGen`，
  构建输出保留在插件自己的 `Intermediate/UnrealBuildTool/Plugins/PuertsGen`。
- 插件根的 `Binaries`、`Intermediate`、`Saved` 及生成的工作区文件在 fork 分支中忽略。

这些改动面向 ModularStudio 使用的 Win64 Unreal Engine 5.9 构建；
上游 Puerts 支持的其他平台未在本 fork 中验证。
