# Puerts fork for Unreal Engine 5.9

[English](README.md) | [中文](README-zh.md)

This is a modified fork of [Tencent/puerts](https://github.com/Tencent/puerts) for Unreal Engine 5.9. It keeps the upstream BSD 3-Clause license and is not an official Tencent release. This manual explains what the fork adds and how an external Unreal project can consume the plugin.

- Fork changes: [MODIFICATIONS.md](MODIFICATIONS.md)
- Upstream license and third-party terms: [LICENSE](LICENSE)
- Bundled V8 license: [ThirdParty/v8_9.4.146.24/LICENSE.v8](ThirdParty/v8_9.4.146.24/LICENSE.v8)

## Requirements

- Unreal Engine 5.9 on Win64. This fork is validated only for the Win64 target; upstream platforms other than Win64 are not validated here.
- Git with Git LFS, so the bundled V8 payload is materialized.
- Node.js and npm on `PATH` on machines that generate project files, build a target or verify the TypeScript workspace. Developers and project automation call the plugin's entry points; those entry points invoke npm.

The plugin itself is the repository root. It contains no project game module and does not require the host project to subclass a game instance or add a settings file.

## Add the plugin to a project

1. Put this repository under the project's `Plugins/` directory, for example `Plugins/Puerts`, with its LFS content checked out. The plugin is enabled by default through `Puerts.uplugin`.
2. Provide the project's script workspace at `<Project>/Scripts/` described below.
3. Generate project files (or run a normal target build) and use the project normally. During project generation `Puerts.Build.cs` writes `<ProjectDir>/<ProjectName>.code-workspace` from `Resources/Scripts.code-workspace`, runs the npm bootstrap, and leaves the project ready for VS Code. No project code is needed to start the script host.

The fork uses these fixed project-relative locations; they are not configurable through settings:

| Project path | Contract |
|---|---|
| `Scripts/Main.ts` | TypeScript entry compiled to `Scripts/JavaScript/Main.js`. The host starts the module named `Main`. |
| `Scripts/System/Log.ts` | Optional source-mapped logging module imported by `Main.ts`. |
| `Scripts/package.json`, `Scripts/package-lock.json` | npm manifest and lockfile. `npm ci` installs them. |
| `Scripts/tsconfig.json` | TypeScript configuration; declarations are generated into `Scripts/Typing`. |
| `Scripts/vite.config.mts` | The project's Vite build. It must emit CommonJS modules under `Scripts/JavaScript` and write the build stamp described below. |
| `Scripts/JavaScript/` | Generated runtime modules plus copied Puerts runtime. Do not edit; generated files are staged automatically. |

### Project-side Vite contract

The fork supplies the host, build hooks and bootstrap helper, not an application bundler. The project owns its Vite configuration. It must:

- emit `Scripts/JavaScript/Main.js` and the modules imported by it;
- keep the generated runtime files under `Scripts/JavaScript`;
- write `Scripts/JavaScript/.puerts-build-stamp` as JSON with the current hand-written TS source list, for example `{"sources":["Main.ts","System/Log.ts"]}`. Write it on every normal build and every watch rebuild. The stamp is read by the bootstrap helper and is never staged.

The fork ships a reference implementation in the ModularStudio repository, but a consuming project may use any equivalent bundler that satisfies this contract.

## What the fork does during a build

The project does not run npm from its UAT packaging command. The plugin owns the script build through UBT:

- `Puerts.Build.cs` bootstraps the workspace during UBT project generation, writes the root `<ProjectName>.code-workspace`, enumerates the current `Scripts/JavaScript` files as NonUFS `RuntimeDependencies`, and registers the build stamp in `ModuleRules.ExternalDependencies`.
- During that project generation the fork passes `--generate-typings` to `Scripts/BootstrapScripts.cjs`. The helper fingerprints reflection inputs (`.h`, `.hpp`, `.inl`, `.uasset`, `.umap`). It skips the editor when the generated files exist and the fingerprint matches. If native headers are newer than the existing `<ProjectName>Editor.target`, it defers Typing refresh and asks for an Editor build instead of generating from stale binaries. Otherwise it runs the incremental `Puerts.Gen EXIT` path (never `FULL`), verifies that `Scripts/Typing` declarations were rewritten, records the fingerprint, and cleans up the editor process. Without an Editor build it reports an explicit skip; a failed or unrefreshed declaration run fails generation.
- `Puerts.uplugin` declares `PreBuildSteps` that run `Scripts/BootstrapScripts.cjs` before every target build, including the Build step of `BuildCookRun`. It also declares `PostBuildSteps`; after an Editor target build the helper runs with `--after-build Editor` and refreshes Typing only when the reflection fingerprint changed. The helper runs `npm ci` when `node_modules` is missing or its installed lock is stale, and `npm run build` when generated output is missing, the source inventory changed, or inputs are newer than the stamp.
- When the helper rebuilds, Vite updates the stamp. UBT then invalidates its makefile through `ExternalDependencies`, re-evaluates `Puerts.Build.cs`, and writes the current JavaScript file list into the target receipt before staging. Adding, editing or removing a TS module therefore needs neither a project refresh nor manual npm commands before packaging.

Every helper operation writes `Saved/Logs/Puerts/<operation>.json` and prints the same compact `Puerts RESULT_JSON: {...}` line to stderr for log consumers. The result uses the `puerts.script-operation` contract, schema version 1, and contains `operation`, `status` (`succeeded`, `skipped`, `deferred`, or `failed`), `reason`, `checks`, and operation-specific `details`. Type checking records each completed prerequisite and the final `types-checked` evidence. Detailed diagnostics remain in the editor log.

During normal iterative editing, a developer can still run `npm run dev` in `Scripts/` to watch-build for the editor's hot reload. `GenerateProjectFiles` refreshes declarations incrementally when reflection inputs changed and the Editor build is current; after an Editor compile the post-build hook refreshes them for reflected changes. `Puerts.Gen FULL` in the editor remains available as an explicit full rebuild. These are editor/development conveniences, not additional build prerequisites.

## Verify the TypeScript workspace

The fork supplies its own UAT command in `Build/Puerts.Automation.csproj`.
UAT discovers it when the plugin is enabled in a project. Project automation
can invoke it but does not implement its npm steps:

```powershell
& $Uat "-ScriptsForProject=<Project>" PuertsVerifyScripts "-Project=<Project>" -RequireEditor
```

The command calls the plugin's bootstrap helper with `--verify-types` and
passes `Saved/Logs/Puerts/verify-types.json` as the result destination. The
helper checks that `Scripts/package.json` and generated declarations exist and
runs `npm run type-check`. `-RequireEditor` additionally requires the built
Editor target receipt because declarations are generated from reflected types
in that build. UAT validates the result contract and its evidence without
treating the helper process exit code as the semantic outcome. It writes the
consumed script data, native exit status, accepted-status flag, outcome, and
validation errors to `Saved/Logs/Puerts/verify-types.uat.json`.

The command does not install packages, build JavaScript, or refresh
declarations; UBT's existing project-generation and pre/post-build hooks own
those steps. Run the focused checks from the plugin root with:

```powershell
node --test Scripts/BootstrapScripts.Tests.cjs
dotnet run --project Tests/PuertsScriptContract/PuertsScriptContract.Tests.csproj -c Release
```

## Runtime contract

`UPuertsScriptSubsystem` in the `Puerts` runtime module is a `UGameInstanceSubsystem`. On initialization it creates a `puerts::FJsEnv` with script root `<Project>/Scripts/JavaScript` and starts `Main` with `ScriptHost` pointing to the subsystem. Each game instance gets a fresh environment. The editor-only `FSourceFileWatcher` reloads generated JS that changes; DebugGame and packaged builds have no watcher. `Deinitialize` releases the environment and currently provides no TypeScript shutdown callback. No V8 inspector port is opened by default.

`Source/DeclarationGenerator` writes declarations to `<Project>/Scripts/Typing`, including `Typing/cpp/index.d.ts`. Its `Puerts.Gen` command accepts `EXIT` to terminate the editor process after a headless declaration run. `Source/JsEnv/Private/DefaultJSModuleLoader.cpp` accepts the absolute script root used by this host.

## Bundled V8

The precompiled Win64 V8 payload is checked into the fork through Git LFS. No developer downloads, installs, builds or configures V8:

- `ThirdParty/v8_9.4.146.24/Inc/`: headers.
- `ThirdParty/v8_9.4.146.24/Lib/Win64MD/wee8.lib`: static library for the Game target.
- `ThirdParty/v8_9.4.146.24/Lib/Win64DLL/`: `v8.dll`, `v8_libplatform.dll`, `v8_libbase.dll`, `zlib.dll` and import libraries for the Editor target.

`Source/JsEnv/JsEnv.Build.cs` resolves V8 only from `PluginDirectory/ThirdParty/v8_9.4.146.24`; there is no machine cache, installer or environment variable. To update V8, replace that directory with a verified precompiled release from [puerts/backend-v8](https://github.com/puerts/backend-v8/releases), update the version/suffix in `JsEnv.Build.cs`, and keep the license notice beside the payload. Everything under `ThirdParty/v8_*/Lib/` is tracked by LFS.

## License

The upstream Puerts `LICENSE`, copyright headers and third-party notices remain in force. This fork is not endorsed by Tencent or the Puerts project. V8 is a separate project with its own BSD-style license, included at `ThirdParty/v8_9.4.146.24/LICENSE.v8`; retain that notice when redistributing the fork or a binary that links V8. See [MODIFICATIONS.md](MODIFICATIONS.md) for the full change list and attribution notes.
