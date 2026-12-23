# Fork modifications

[English](MODIFICATIONS.md) | [中文](MODIFICATIONS-zh.md)

This branch is a modified, plugin-root fork of [Tencent/puerts](https://github.com/Tencent/puerts),
adapted for Unreal Engine 5.9 and maintained by the ModularStudio project for use in
any Unreal project. It is not an official Tencent release and Tencent does not
endorse it.

## Attribution and license

The original Puerts `LICENSE` and copyright notices are retained unchanged.
Puerts is licensed under the BSD 3-Clause license, with the third-party
components and their licenses listed in `LICENSE`. Keep `LICENSE`, the
copyright headers, and those third-party notices with redistributed source or
binary copies. Do not use the Tencent or Puerts names to imply endorsement of
this fork.

V8 is a separate project with its own BSD-style license and notices. This fork
redistributes precompiled Win64 V8 libraries under `ThirdParty/v8_9.4.146.24`
(stored through Git LFS); the V8 license text is kept beside them in
`ThirdParty/v8_9.4.146.24/LICENSE.v8`. If you redistribute this fork or binaries
generated with V8 statically linked (the Win64 Game target does this), retain
the V8 copyright and license notice required by that distribution.

## Changes from upstream

- The branch root is the Unreal plugin itself (`Puerts.uplugin`, `Source/`,
  `Content/`, etc.) instead of the `unreal/Puerts` subdirectory of the upstream
  monorepo. Unreal/Unity sources outside the plugin are not part of this branch.
- V8 is supplied as precompiled Win64 headers and libraries under
  `ThirdParty/v8_9.4.146.24` (Git LFS). `Source/JsEnv/JsEnv.Build.cs` resolves
  `Inc` and `Lib` from the plugin itself; no per-machine V8 cache or installer
  is required. V8 runtime DLLs are staged for the Editor; the Game target links
  `wee8.lib` statically.
- `Source/JsEnv/Private/DefaultJSModuleLoader.cpp` accepts an absolute
  `ScriptRoot` for the project script host.
- `Source/DeclarationGenerator` writes generated declarations to the project
  workspace at `<ProjectDir>/Scripts/Typing` (including the template-binding
  `Typing/cpp/index.d.ts`) instead of copying them to the project root.
  `Puerts.Gen` accepts an `EXIT` argument and exits the editor process after
  generating, so the headless project-generation path can finish cleanly.
- `Source/Puerts/Public/PuertsScriptSubsystem.h` adds `UPuertsScriptSubsystem`,
  a `UGameInstanceSubsystem` that owns `FJsEnv`, starts `Main`, and
  hot-reloads generated JS in the editor. The `Puerts` module now loads in the
  `Default` phase.
- `Source/Puerts/Puerts.Build.cs` writes the project-root
  `<ProjectName>.code-workspace` from `Resources/Scripts.code-workspace`,
  enumerates the current `Scripts/JavaScript` files as NonUFS
  `RuntimeDependencies`, and registers the generated build stamp in
  `ExternalDependencies`. During project generation it also invokes
  `Scripts/BootstrapScripts.cjs` so a fresh checkout gets `node_modules` and
  initial generated JS. With `--generate-typings`, the helper fingerprints
  reflection inputs, skips when Typing is current, defers when native headers
  are newer than the Editor build, and otherwise runs the incremental
  `Puerts.Gen EXIT` path, verifies files under `Scripts/Typing` were rewritten,
  records the fingerprint, and cleans up the editor process.
  The helper writes a versioned `puerts.script-operation` JSON result to
  `Saved/Logs/Puerts/<operation>.json` and mirrors a compact result line to
  stderr. It records prerequisite checks, completed type-check evidence,
  operation details, failures that happen before npm starts, and the final
  state. Windows host arguments are escaped for the Microsoft C runtime, and
  build hooks can discover the project from the plugin location without
  relying on a directory argument that ends in a backslash.
- `Puerts.uplugin` declares `PreBuildSteps` that run
  `Scripts/BootstrapScripts.cjs` before every target build. The helper runs
  `npm ci` when dependencies are missing/stale and `npm run build` when the
  generated stamp or source inventory is outdated. Vite's build stamp records
  the TS source list; when the helper rebuilds, the stamp changes, UBT
  invalidates the makefile through `ExternalDependencies`, re-evaluates
  `Puerts.Build.cs`, and writes the updated JS list to the target receipt
  before staging. Adding or removing a TS module therefore requires neither
  project regeneration nor a project-specific packaging override.
- `PostBuildSteps` call the same helper with `--after-build Editor`. When an
  Editor compile finishes, Typing is refreshed incrementally only if the
  reflection-input fingerprint changed; non-reflection C++ changes do not
  trigger declaration generation.
- The fork supplies `Build/Puerts.Automation.csproj` and its
  `PuertsVerifyScripts` UAT command. The command calls
  `Scripts/BootstrapScripts.cjs --verify-types`, which checks for
  `Scripts/package.json` and generated declarations, then runs
  `npm run type-check`. `-RequireEditor` also requires the Editor target
  receipt. UAT validates the documented JSON contract and its evidence using
  `Build/PuertsScriptContract.cs`; it writes the consumed payload, native exit
  status, accepted-status flag, outcome, and validation errors to
  `Saved/Logs/Puerts/verify-types.uat.json`. Process exit status is diagnostic
  data rather than the semantic result. This check is owned by the plugin
  rather than by a host project command. Focused Node and C# contract tests
  cover structured success, failure, missing evidence, malformed results, and
  disagreement between process status and result status.
- The C# Unreal Header Tool plugin was renamed from
  `CSharpParamDefaultValueMetas` to `PuertsGen`; its build output stays under
  the plugin's own `Intermediate/UnrealBuildTool/Plugins/PuertsGen`.
- Build outputs (`Binaries`, `Intermediate`, `Saved`) and generated workspace
  files are ignored in this plugin-root branch.

These changes target Win64 Unreal Engine 5.9 and were validated in the
ModularStudio project. Other platforms supported by upstream Puerts were not
validated on this fork.
