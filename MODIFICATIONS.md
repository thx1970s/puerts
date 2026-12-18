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
- `Source/Puerts/Public/PuertsScriptSubsystem.h` adds `UPuertsScriptSubsystem`,
  a `UGameInstanceSubsystem` that owns `FJsEnv`, starts `Main`, and
  hot-reloads generated JS in the editor. The `Puerts` module now loads in the
  `Default` phase.
- `Source/Puerts/Puerts.Build.cs` writes the project-root
  `ModularStudio.code-workspace` from the tracked template under `Resources/`.
  During UBT project generation it also bootstraps the project's `Scripts/`
  workspace: it runs `npm ci` when `node_modules` is absent or its lock state
  is stale, and `npm run build` when `Scripts/JavaScript/Main.js` is missing or
  older than the TS sources, config, or copied runtime. It deliberately does
  not enumerate generated JS into the UBT receipt; per-file registration would
  require project regeneration whenever a new TS module is added.
- The C# Unreal Header Tool plugin was renamed from
  `CSharpParamDefaultValueMetas` to `PuertsGen`; its build output stays under
  the plugin's own `Intermediate/UnrealBuildTool/Plugins/PuertsGen`.
- Build outputs (`Binaries`, `Intermediate`, `Saved`) and generated workspace
  files are ignored in this plugin-root branch.

These changes target the Win64 Unreal Engine 5.9 build used by ModularStudio.
Other platforms supported by upstream Puerts were not validated on this fork.
