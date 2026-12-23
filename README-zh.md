# Unreal Engine 5.9 的 Puerts fork

[English](README.md) | [中文](README-zh.md)

这是 [Tencent/puerts](https://github.com/Tencent/puerts) 面向 Unreal Engine 5.9 的修改版 fork。它保留上游的 BSD 3-Clause 许可证，不是腾讯官方发行版。本手册说明该 fork 增加了什么，以及外部 Unreal 项目如何使用这个插件。

- fork 改动：[MODIFICATIONS.md](MODIFICATIONS.md)（默认英文；[中文版](MODIFICATIONS-zh.md)）
- 上游许可证及第三方组件条款：[LICENSE](LICENSE)
- 内置 V8 的许可：[ThirdParty/v8_9.4.146.24/LICENSE.v8](ThirdParty/v8_9.4.146.24/LICENSE.v8)

## 环境要求

- Win64 上的 Unreal Engine 5.9。本 fork 只在 Win64 目标上验证；上游支持的其他平台未在此 fork 中验证。
- 带 Git LFS 的 Git，以检出内置 V8 负载。
- 在生成工程文件、构建目标或校验 TypeScript 工作区的机器上，Node.js 和 npm 必须在 `PATH` 中。开发者或项目自动化调用插件入口，再由这些入口调用 npm。

插件本身就是仓库根目录。它不包含宿主项目的游戏模块，也不要求宿主项目继承 GameInstance 或增加配置文件。

## 将插件加入项目

1. 把本仓库放到项目的 `Plugins/` 目录下，例如 `Plugins/Puerts`，并检出其 LFS 内容。插件通过 `Puerts.uplugin` 默认启用。
2. 按下面的说明在 `<Project>/Scripts/` 提供项目的脚本工作区。
3. 生成工程文件（或直接进行普通目标构建），然后照常使用项目。生成工程文件期间，`Puerts.Build.cs` 会用 `Resources/Scripts.code-workspace` 写出 `<ProjectDir>/<ProjectName>.code-workspace`、运行 npm bootstrap，使项目可以直接在 VS Code 中打开。无需编写项目代码即可启动脚本宿主。

该 fork 使用以下固定的项目相对路径，不通过设置项配置：

| 项目路径 | 约定 |
|---|---|
| `Scripts/Main.ts` | TypeScript 入口，编译为 `Scripts/JavaScript/Main.js`。宿主启动名为 `Main` 的模块。 |
| `Scripts/System/Log.ts` | 可选的源码定位日志模块，由 `Main.ts` 导入。 |
| `Scripts/package.json`、`Scripts/package-lock.json` | npm 清单和锁文件，供 `npm ci` 使用。 |
| `Scripts/tsconfig.json` | TypeScript 配置；生成的声明写入 `Scripts/Typing`。 |
| `Scripts/vite.config.mts` | 项目的 Vite 构建。它必须在 `Scripts/JavaScript` 下输出 CommonJS 模块，并写出下述 build stamp。 |
| `Scripts/JavaScript/` | 生成的运行时模块及复制的 Puerts 运行时。不要手动编辑；生成文件会被自动暂存。 |

### 项目侧 Vite 约定

fork 提供宿主、构建钩子和 bootstrap helper，但不提供应用打包器；Vite 配置由项目自己维护。它必须：

- 输出 `Scripts/JavaScript/Main.js` 及被它导入的模块；
- 把运行时生成文件保留在 `Scripts/JavaScript` 下；
- 把当前手写 TS 源码清单写成 JSON 到 `Scripts/JavaScript/.puerts-build-stamp`，例如 `{"sources":["Main.ts","System/Log.ts"]}`。普通构建和每次 watch 重建都必须更新它。bootstrap helper 读取该 stamp，且 stamp 不会进入打包。

fork 在 ModularStudio 仓库中带有参考实现，但使用该插件的项目可以使用任何满足此约定的等价打包器。

## 构建期间 fork 做什么

项目不需要在 UAT 打包命令里运行 npm；插件通过 UBT 负责脚本构建：

- `Puerts.Build.cs` 在 UBT 生成工程文件期间初始化工作区、写出项目根目录的 `<ProjectName>.code-workspace`、把当前 `Scripts/JavaScript` 文件登记为 NonUFS `RuntimeDependencies`，并把 build stamp 登记到 `ModuleRules.ExternalDependencies`。
- 同一次工程生成中，fork 会以 `--generate-typings` 调用 `Scripts/BootstrapScripts.cjs`。helper 为反射输入（`.h`、`.hpp`、`.inl`、`.uasset`、`.umap`）计算指纹：已有生成文件且指纹未变时跳过编辑器；原生头文件新于已有 `<ProjectName>Editor.target` 时，不使用旧二进制生成，而是延后并提示先构建 Editor；其余情况运行增量 `Puerts.Gen EXIT`（不再使用 `FULL`），核验 `Scripts/Typing` 声明确实被重写、记录指纹并清理编辑器进程。无 Editor 构建时输出明确跳过；声明生成失败或未刷新则工程生成失败。
- `Puerts.uplugin` 声明 `PreBuildSteps`，每次构建目标前（包括 `BuildCookRun` 的 Build 阶段）运行 `Scripts/BootstrapScripts.cjs`。它还声明 `PostBuildSteps`：Editor 目标构建完成后以 `--after-build Editor` 运行 helper，只在反射指纹变化时刷新 Typing。当 `node_modules` 缺失或已安装锁过期时，helper 运行 `npm ci`；当生成物缺失、源码清单变化或输入比 stamp 新时，helper 运行 `npm run build`。
- helper 重建后，Vite 更新 stamp。UBT 通过 `ExternalDependencies` 使 makefile 失效并重新评估 `Puerts.Build.cs`，在 Stage 之前把当前 JavaScript 文件清单写入 target receipt。因此新增、修改或删除 TS 模块都不需要刷新工程，也不需要在打包前手动运行 npm。

每次 helper 操作都会写入 `Saved/Logs/Puerts/<operation>.json`，并向 stderr 打印一行相同的精简 `Puerts RESULT_JSON: {...}` 供日志读取。结果采用 `puerts.script-operation` 契约和版本 1，包含 `operation`、`status`（`succeeded`、`skipped`、`deferred` 或 `failed`）、`reason`、`checks` 和操作相关的 `details`。类型检查会记录每项已经完成的前置条件和最终的 `types-checked` 证据。详细诊断保留在编辑器日志中。

日常迭代时，开发者仍可在 `Scripts/` 中运行 `npm run dev` 进行监听构建供编辑器热重载。反射输入变化且 Editor 构建有效时，`GenerateProjectFiles` 会增量刷新声明；Editor 编译完成后由 post-build 钩子针对反射变化刷新声明。在编辑器中执行 `Puerts.Gen FULL` 仍可作为显式全量重建。这些是编辑器/开发便利，不是额外的构建前置条件。

## 校验 TypeScript 工作区

该 fork 在 `Build/Puerts.Automation.csproj` 中提供自己的 UAT 命令。插件在项目
中启用时，UAT 会发现该命令。项目自动化可以调用它，但不实现其中的 npm
步骤：

```powershell
& $Uat "-ScriptsForProject=<Project>" PuertsVerifyScripts "-Project=<Project>" -RequireEditor
```

该命令通过 `--verify-types` 调用插件自己的 bootstrap helper，并把
`Saved/Logs/Puerts/verify-types.json` 作为结果目标传入。helper 检查
`Scripts/package.json` 和生成的声明是否存在，再运行 `npm run type-check`。
`-RequireEditor` 还会要求已构建的 Editor 目标凭据存在，因为声明来自该构建
中的反射类型。UAT 校验结果契约及其证据，不把 helper 的进程退出码当作语义
结果。它把读取到的脚本数据、原生退出状态、是否接受该状态、判定结果和校验
错误写入 `Saved/Logs/Puerts/verify-types.uat.json`。

该命令不安装依赖、不构建 JavaScript，也不刷新声明；UBT 现有的工程生成和
pre/post-build 钩子负责这些步骤。在插件根目录运行以下专项检查：

```powershell
node --test Scripts/BootstrapScripts.Tests.cjs
dotnet run --project Tests/PuertsScriptContract/PuertsScriptContract.Tests.csproj -c Release
```

## 运行时契约

`Puerts` 运行时模块中的 `UPuertsScriptSubsystem` 是一个 `UGameInstanceSubsystem`。初始化时它创建 `puerts::FJsEnv`，脚本根为 `<Project>/Scripts/JavaScript`，并启动 `Main`，把指向子系统的 `ScriptHost` 作为参数传入。每个游戏实例得到一份新环境。仅在编辑器中编译的 `FSourceFileWatcher` 会重新加载发生变化的生成 JS；DebugGame 和打包构建没有 watcher。`Deinitialize` 释放环境，目前不提供 TypeScript 关闭回调。默认不开放 V8 inspector 端口。

`Source/DeclarationGenerator` 把声明写到 `<Project>/Scripts/Typing`，包括 `Typing/cpp/index.d.ts`。其 `Puerts.Gen` 命令接受 `EXIT`，用于在无界面生成声明后终止编辑器进程。`Source/JsEnv/Private/DefaultJSModuleLoader.cpp` 接受该宿主使用的绝对脚本根路径。

## 内置 V8

预编译 Win64 V8 负载通过 Git LFS 提交在 fork 中。开发者不需要下载、安装、编译或配置 V8：

- `ThirdParty/v8_9.4.146.24/Inc/`：头文件。
- `ThirdParty/v8_9.4.146.24/Lib/Win64MD/wee8.lib`：Game 目标使用的静态库。
- `ThirdParty/v8_9.4.146.24/Lib/Win64DLL/`：Editor 目标使用的 `v8.dll`、`v8_libplatform.dll`、`v8_libbase.dll`、`zlib.dll` 及导入库。

`Source/JsEnv/JsEnv.Build.cs` 只从 `PluginDirectory/ThirdParty/v8_9.4.146.24` 解析 V8，不使用机器缓存、安装器或环境变量。更新 V8 时，用来自 [puerts/backend-v8](https://github.com/puerts/backend-v8/releases) 的已验证预编译发行包替换该目录，更新 `JsEnv.Build.cs` 中的版本/后缀，并在负载旁保留许可声明。`ThirdParty/v8_*/Lib/` 下的全部文件由 LFS 跟踪。

## 许可

上游 Puerts 的 `LICENSE`、版权头和第三方声明继续有效。本 fork 不代表腾讯或 Puerts 项目的背书。V8 是独立项目，使用自己的 BSD 风格许可，许可文本位于 `ThirdParty/v8_9.4.146.24/LICENSE.v8`；再分发本 fork 或链接 V8 的二进制时请保留该声明。完整改动列表和署名说明见 [MODIFICATIONS.md](MODIFICATIONS.md)（[中文](MODIFICATIONS-zh.md)）。
