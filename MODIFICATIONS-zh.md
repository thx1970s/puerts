# 本 fork 的修改说明

[English](MODIFICATIONS.md) | [中文](MODIFICATIONS-zh.md)

本分支是 [Tencent/puerts](https://github.com/Tencent/puerts) 的插件根目录修改版
fork，针对 Unreal Engine 5.9 适配，为 ModularStudio 项目维护。它不是腾讯官方发行版，也不代表腾讯背书。

## 署名与许可

保留原始 Puerts `LICENSE` 及版权声明不变。Puerts 采用 BSD 3-Clause 许可，
第三方组件及其许可见 `LICENSE`。再分发源码或二进制副本时，请保留 `LICENSE`、
原版权头以及其中的第三方声明。不得使用 Tencent 或 Puerts 的名义暗示本 fork 获得其背书。

V8 是独立项目，采用其自身的 BSD 风格许可及声明。本 fork **不随仓库分发 V8 二进制**。
`Scripts/InstallV8.ps1` 只在本机下载并解压锁定的上游预编译 V8 包供构建使用。
如果分发静态链接 V8 的二进制（Win64 Game 目标会静态链接）或再分发下载的 V8 包，
请按对应发行物要求附带 V8 的许可与声明。

## 相对上游的改动

- 分支根目录直接是 Unreal 插件（`Puerts.uplugin`、`Source/`、`Content/` 等），
  不是上游 monorepo 下的 `unreal/Puerts` 子目录；此分支不包含插件之外的 Unreal/Unity 源码。
- V8 由 `Scripts/InstallV8.ps1` 安装到本机缓存
  `%LOCALAPPDATA%\Puerts\V8`（可用 `PUERTS_V8_ROOT` 覆盖）。
  `Source/JsEnv/JsEnv.Build.cs` 从该缓存解析 `Inc` 与 `Lib`；V8 二进制不入 Git。
- `Source/JsEnv/Private/DefaultJSModuleLoader.cpp` 接受绝对 `ScriptRoot`，供项目脚本宿主使用。
- `Source/DeclarationGenerator` 将生成的声明写入项目工作区
  `<ProjectDir>/Scripts/Typing`（包括模板绑定的 `Typing/cpp/index.d.ts`），不再复制到项目根目录。
- `Source/Puerts/Public/PuertsScriptSubsystem.h` 增加 `UPuertsScriptSubsystem`：
  一个持有 `FJsEnv`、启动 `QuickStart` 并在编辑器中热重载生成 JS 的 `UGameInstanceSubsystem`。
  `Puerts` 模块加载阶段改为 `Default`。
- `Source/Puerts/Puerts.Build.cs` 将项目生成的 `Scripts/JavaScript` 登记为 NonUFS
  运行时依赖，并用 `Resources/` 下的受控模板生成项目根目录的 `ModularStudio.code-workspace`。
- C# Unreal Header Tool 插件从 `CSharpParamDefaultValueMetas` 改名为 `PuertsGen`，
  构建输出保留在插件自己的 `Intermediate/UnrealBuildTool/Plugins/PuertsGen`。
- 插件根的 `Binaries`、`Intermediate`、`Saved` 及生成的工作区文件在 fork 分支中忽略。

这些改动面向 ModularStudio 使用的 Win64 Unreal Engine 5.9 构建；
上游 Puerts 支持的其他平台未在本 fork 中验证。
