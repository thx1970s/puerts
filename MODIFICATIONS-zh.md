# 本 fork 的修改说明

[English](MODIFICATIONS.md) | [中文](MODIFICATIONS-zh.md)

本分支是 [Tencent/puerts](https://github.com/Tencent/puerts) 的插件根目录修改版
fork，针对 Unreal Engine 5.9 适配，由 ModularStudio 项目维护，可供任意 Unreal 项目使用。
它不是腾讯官方发行版，也不代表腾讯背书。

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
  `Puerts.Gen` 接受 `EXIT` 参数，在生成后退出编辑器进程，使无界面工程生成流程能够正常结束。
- `Source/Puerts/Public/PuertsScriptSubsystem.h` 增加 `UPuertsScriptSubsystem`：
  一个持有 `FJsEnv`、启动 `Main` 并在编辑器中热重载生成 JS 的 `UGameInstanceSubsystem`。
  `Puerts` 模块加载阶段改为 `Default`。
- `Source/Puerts/Puerts.Build.cs` 用 `Resources/Scripts.code-workspace`
  模板生成项目根目录的 `<ProjectName>.code-workspace`，把当前的
  `Scripts/JavaScript` 文件枚举为 NonUFS `RuntimeDependencies`，并把生成的
  build stamp 登记为 `ExternalDependencies`。生成工程文件时它还会调用
  `Scripts/BootstrapScripts.cjs`，为 fresh checkout 安装依赖并完成初次 JS 构建。
  带 `--generate-typings` 时，helper 为反射输入计算指纹：Typing 已是最新则跳过；
  原生头文件新于 Editor 构建则延后并提示先构建；否则运行增量 `Puerts.Gen EXIT`，
  核验 `Scripts/Typing` 下文件确实被重写、记录指纹并清理编辑器进程。
  helper 把版本化的 `puerts.script-operation` JSON 结果写入
  `Saved/Logs/Puerts/<operation>.json`，并把精简结果行同步打印到 stderr。
  结果记录前置检查、已完成的类型检查证据、操作细节、npm 启动前发生的失败
  以及最终状态。Windows 宿主参数按 Microsoft C 运行时规则转义；构建钩子
  可以从插件位置发现项目，不依赖带尾部反斜杠的目录参数。
- `Puerts.uplugin` 声明 `PreBuildSteps`，每次构建目标前运行
  `Scripts/BootstrapScripts.cjs`。该脚本在缺少依赖或锁过期时运行 `npm ci`，
  在 build stamp 或源码清单过期时运行 `npm run build`。Vite 把 TS 源码清单写入
  build stamp；helper 重建后 stamp 变化，UBT 通过 `ExternalDependencies` 使
  makefile 失效并重新评估 `Puerts.Build.cs`，在 Stage 前把最新的 JS 清单写入
  target receipt。因此新增或删除 TS 模块既不需要重新生成工程，也不需要项目级
  打包路径覆盖配置。
- `PostBuildSteps` 以 `--after-build Editor` 调用同一 helper。Editor 编译完成后，
  只有反射输入指纹变化时才增量刷新 Typing；与反射无关的 C++ 修改不会触发声明生成。
- 该 fork 提供 `Build/Puerts.Automation.csproj` 及其
  `PuertsVerifyScripts` UAT 命令。该命令调用
  `Scripts/BootstrapScripts.cjs --verify-types`，先检查
  `Scripts/package.json` 和生成的声明，再运行 `npm run type-check`。
  `-RequireEditor` 还会要求已构建的 Editor 目标凭据存在。UAT 用
  `Build/PuertsScriptContract.cs` 校验文档约定的 JSON 契约及其证据，并把
  读取到的数据、原生退出状态、是否接受该状态、判定结果和校验错误写入
  `Saved/Logs/Puerts/verify-types.uat.json`。进程退出状态只作为诊断数据，
  不作为语义结果。这项检查由插件拥有，不由宿主项目的命令实现。Node 和 C#
  专项契约测试覆盖结构化成功、失败、证据缺失、结果格式错误，以及进程状态
  与结果状态不一致的情况。
- C# Unreal Header Tool 插件从 `CSharpParamDefaultValueMetas` 改名为 `PuertsGen`，
  构建输出保留在插件自己的 `Intermediate/UnrealBuildTool/Plugins/PuertsGen`。
- 插件根的 `Binaries`、`Intermediate`、`Saved` 及生成的工作区文件在 fork 分支中忽略。

这些改动面向 Win64 Unreal Engine 5.9，并在 ModularStudio 项目中验证；
上游 Puerts 支持的其他平台未在本 fork 中验证。
