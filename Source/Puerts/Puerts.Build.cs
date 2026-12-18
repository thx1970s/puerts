/*
* Tencent is pleased to support the open source community by making Puerts available.
* Copyright (C) 2020 Tencent.  All rights reserved.
* Puerts is licensed under the BSD 3-Clause License, except for the third-party components listed in the file 'LICENSE' which may be subject to their corresponding license terms. 
* This file is subject to the terms and conditions defined in file 'LICENSE', which is part of this source code package.
*/

using System;
using System.IO;
using UnrealBuildTool;

public class Puerts : ModuleRules 
{
    public Puerts(ReadOnlyTargetRules Target) : base(Target) 
    {
        PublicDependencyModuleNames.AddRange(
            new string[]
            {
                "Core", "CoreUObject", "Engine", "InputCore", "Serialization", "OpenSSL","UMG","JsEnv",
            }
        );

        // The project-owned Scripts workspace is not a UE content directory. This
        // plugin owns the FJsEnv host, so it also stages the generated runtime JS as
        // loose files under the project root rather than inside the plugin.
        if (Target.ProjectFile != null)
        {
            string ProjectDirectory = Path.GetDirectoryName(Target.ProjectFile.FullName);
            string JavaScriptDirectory = Path.Combine(ProjectDirectory, "Scripts", "JavaScript");
            if (Directory.Exists(JavaScriptDirectory))
            {
                foreach (string JavaScriptFile in Directory.GetFiles(JavaScriptDirectory, "*", SearchOption.AllDirectories))
                {
                    string RelativePath = Path.GetRelativePath(ProjectDirectory, JavaScriptFile).Replace('\\', '/');
                    RuntimeDependencies.Add("$(ProjectDir)/" + RelativePath, StagedFileType.NonUFS);
                }
            }

            // UBT evaluates this module while refreshing project files. Generate the
            // project-root editor workspace from the plugin template there, without
            // involving the project's RefreshProject wrappers or automation commands.
            string WorkspaceTemplate = Path.Combine(PluginDirectory, "Resources", "ModularStudio.code-workspace");
            string WorkspaceFile = Path.Combine(ProjectDirectory, "ModularStudio.code-workspace");
            if (File.Exists(WorkspaceTemplate))
            {
                string WorkspaceContent = File.ReadAllText(WorkspaceTemplate);
                if (!File.Exists(WorkspaceFile) || File.ReadAllText(WorkspaceFile) != WorkspaceContent)
                {
                    File.WriteAllText(WorkspaceFile, WorkspaceContent);
                }
            }
        }
        
        if (Target.bBuildEditor == true)
        {
            PrivateDependencyModuleNames.Add("UnrealEd");
        }

        //PublicDefinitions.Add(string.Format("DECL_OUTPUT_PATH={0}", Path.GetFullPath(Path.Combine(ModuleDirectory, "..", "..", "Content", "Scripts"))));
    }
}
