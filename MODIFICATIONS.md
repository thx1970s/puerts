# Fork modifications

[English](MODIFICATIONS.md) | [中文](MODIFICATIONS-zh.md)

This branch is a modified, plugin-root fork of [Tencent/puerts](https://github.com/Tencent/puerts),
adapted for Unreal Engine 5.9 and maintained for the ModularStudio project.
It is not an official Tencent release and Tencent does not endorse it.

## Attribution and license

The original Puerts `LICENSE` and copyright notices are retained unchanged.
Puerts is licensed under the BSD 3-Clause license, with the third-party
components and their licenses listed in `LICENSE`. Keep `LICENSE`, the
copyright headers, and those third-party notices with redistributed source or
binary copies. Do not use the Tencent or Puerts names to imply endorsement of
this fork.

V8 is a separate project with its own BSD-style license and notices. This fork
does **not** distribute V8 binaries. `Scripts/InstallV8.ps1` downloads and
unpacks a pinned upstream prebuilt V8 package on the local machine for builds.
If you distribute binaries generated with V8 statically linked (the Win64 Game
target does this) or redistribute the downloaded V8 package itself, include the
V8 license and notices required by that distribution.

## Changes from upstream

- The branch root is the Unreal plugin itself (`Puerts.uplugin`, `Source/`,
  `Content/`, etc.) instead of the `unreal/Puerts` subdirectory of the upstream
  monorepo. Unreal/Unity sources outside the plugin are not part of this branch.
- V8 is supplied by `Scripts/InstallV8.ps1` into a per-machine cache under
  `%LOCALAPPDATA%\Puerts\V8` (override with `PUERTS_V8_ROOT`).
  `Source/JsEnv/JsEnv.Build.cs` resolves `Inc` and `Lib` from that cache;
  V8 binaries are not stored in Git.
- `Source/JsEnv/Private/DefaultJSModuleLoader.cpp` accepts an absolute
  `ScriptRoot` for the project script host.
- `Source/DeclarationGenerator` writes generated declarations to the project
  workspace at `<ProjectDir>/Scripts/Typing` (including the template-binding
  `Typing/cpp/index.d.ts`) instead of copying them to the project root.
- `Source/Puerts/Public/PuertsScriptSubsystem.h` adds `UPuertsScriptSubsystem`,
  a `UGameInstanceSubsystem` that owns `FJsEnv`, starts `QuickStart`, and
  hot-reloads generated JS in the editor. The `Puerts` module now loads in the
  `Default` phase.
- `Source/Puerts/Puerts.Build.cs` registers the project's generated
  `Scripts/JavaScript` files as NonUFS runtime dependencies and writes the
  project-root `ModularStudio.code-workspace` from the tracked template under
  `Resources/`.
- The C# Unreal Header Tool plugin was renamed from
  `CSharpParamDefaultValueMetas` to `PuertsGen`; its build output stays under
  the plugin's own `Intermediate/UnrealBuildTool/Plugins/PuertsGen`.
- Build outputs (`Binaries`, `Intermediate`, `Saved`) and generated workspace
  files are ignored in this plugin-root branch.

These changes target the Win64 Unreal Engine 5.9 build used by ModularStudio.
Other platforms supported by upstream Puerts were not validated on this fork.
