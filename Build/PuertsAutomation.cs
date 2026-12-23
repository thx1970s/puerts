// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using AutomationTool;
using EpicGames.Core;
using Microsoft.Extensions.Logging;
using UnrealBuildBase;

namespace Puerts.Automation;

internal static class PuertsAutomationLog
{
	private static readonly Action<ILogger, string, Exception?> s_information =
		LoggerMessage.Define<string>(LogLevel.Information, new EventId(2001, "Information"), "{Message}");

	private static readonly Action<ILogger, string, Exception?> s_warning =
		LoggerMessage.Define<string>(LogLevel.Warning, new EventId(2002, "Warning"), "{Message}");

	private static readonly Action<ILogger, string, Exception?> s_error =
		LoggerMessage.Define<string>(LogLevel.Error, new EventId(2003, "Error"), "{Message}");

	public static void Information(ILogger logger, string message)
	{
		s_information(logger, message, null);
	}

	public static void Warning(ILogger logger, string message)
	{
		s_warning(logger, message, null);
	}

	public static void Error(ILogger logger, string message)
	{
		s_error(logger, message, null);
	}
}

[Help("Verifies the project Scripts workspace through the Puerts fork's script bootstrap contract.")]
[Help("Usage: RunUAT.bat -ScriptsForProject=<uproject> PuertsVerifyScripts -Project=<uproject> [-RequireEditor]")]
[Help("Runs the Puerts-owned helper with --verify-types, which uses npm run type-check and never installs or builds on its own.")]
[Help("-RequireEditor fails unless the project has an Editor target receipt and the generated declarations it needs.")]
[Help("The UAT outcome is determined from Saved/Logs/Puerts/verify-types.json, not from the helper process exit code.")]
public sealed class PuertsVerifyScripts : BuildCommand
{
	public override ExitCode Execute()
	{
		string? rawProject = ParseParamValue("Project");
		if (string.IsNullOrWhiteSpace(rawProject))
		{
			throw new AutomationException(ExitCode.Error_Arguments, "Missing required -Project=<absolute path to .uproject>.");
		}

		string projectFile = Path.GetFullPath(rawProject);
		if (!File.Exists(projectFile) || !projectFile.EndsWith(".uproject", StringComparison.OrdinalIgnoreCase))
		{
			throw new AutomationException(ExitCode.Error_Arguments, "Project file does not exist or is not a .uproject: {0}", projectFile);
		}

		string projectDirectory = Path.GetDirectoryName(projectFile)!;
		string projectName = Path.GetFileNameWithoutExtension(projectFile);
		string? pluginDirectory = FindPluginDirectory(projectDirectory, projectName);
		if (pluginDirectory is null)
		{
			throw new AutomationException(ExitCode.Error_Unknown, "Enabled Puerts plugin was not found in the project.");
		}

		string helper = Path.Combine(pluginDirectory, "Scripts", "BootstrapScripts.cjs");
		if (!File.Exists(helper))
		{
			throw new AutomationException(ExitCode.Error_Unknown, "Puerts bootstrap helper was not found: {0}", helper);
		}

		string resultPath = PuertsScriptContract.ResultPath(projectDirectory, "verify-types");
		List<string> arguments = [helper, projectDirectory, pluginDirectory, "--verify-types", "--result", resultPath];
		if (ParseParam("require-editor"))
		{
			arguments.Add("--require-editor");
		}

		ProcessStartInfo info = new()
		{
			FileName = ResolveNodeOnPath(),
			WorkingDirectory = projectDirectory,
			UseShellExecute = false,
			RedirectStandardOutput = true,
			RedirectStandardError = true,
		};
		foreach (string argument in arguments)
		{
			info.ArgumentList.Add(argument);
		}

		try
		{
			Directory.CreateDirectory(Path.GetDirectoryName(resultPath)!);
			File.Delete(resultPath);
			using Process process = Process.Start(info) ?? throw new InvalidOperationException("Process.Start returned null.");
			Task<string> standardOutput = process.StandardOutput.ReadToEndAsync();
			Task<string> standardError = process.StandardError.ReadToEndAsync();
			process.WaitForExit();
			string output = standardOutput.GetAwaiter().GetResult();
			if (!string.IsNullOrWhiteSpace(output))
			{
				PuertsAutomationLog.Information(CommandUtils.Logger, output);
			}
			string errorOutput = standardError.GetAwaiter().GetResult();
			if (!string.IsNullOrWhiteSpace(errorOutput))
			{
				PuertsAutomationLog.Warning(CommandUtils.Logger, errorOutput);
			}

			string uatResultPath = PuertsScriptContract.UatResultPath(projectDirectory, "verify-types");
			File.Delete(uatResultPath);
			List<string> errors = [];
			PuertsScriptResult result = PuertsScriptContract.ReadAndValidate(
				resultPath,
				"verify-types",
				message =>
				{
					errors.Add(message);
					PuertsAutomationLog.Error(CommandUtils.Logger, message);
				});
			bool succeeded = PuertsScriptContract.IsSuccessful(
				result,
				"verify-types",
				message =>
				{
					errors.Add(message);
					PuertsAutomationLog.Error(CommandUtils.Logger, message);
				});
			PuertsScriptContract.WriteUatResult(uatResultPath, new PuertsScriptUatResult
			{
				Contract = PuertsScriptContract.ContractName,
				SchemaVersion = PuertsScriptContract.SchemaVersion,
				Operation = "verify-types",
				NativeExitCode = process.ExitCode,
				NativeExitCodeAccepted = succeeded && process.ExitCode != 0,
				Outcome = succeeded ? "succeeded" : "failed",
				ScriptResultPath = resultPath,
				ScriptResult = PuertsScriptContract.ReadRawResult(resultPath),
				Errors = errors,
			});
			if (!succeeded)
			{
				PuertsAutomationLog.Error(
					CommandUtils.Logger,
					$"Puerts script verification did not succeed according to the structured result. Native exit code: {process.ExitCode}. Result: {resultPath}. UAT result: {uatResultPath}");
				return ExitCode.Error_Unknown;
			}
			PuertsAutomationLog.Information(
				CommandUtils.Logger,
				$"Puerts script verification succeeded according to the structured result. Native exit code: {process.ExitCode}. Result: {resultPath}. UAT result: {uatResultPath}");
			return ExitCode.Success;
		}
		catch (Exception exception) when (exception is not AutomationException)
		{
			throw new AutomationException(ExitCode.Error_Unknown, "Failed to run Puerts type check: {0}", exception.Message);
		}
	}

	private static string? FindPluginDirectory(string projectDirectory, string projectName)
	{
		FileReference projectFile = new(Path.Combine(projectDirectory, projectName + ".uproject"));
		DirectoryReference projectPluginsDirectory = DirectoryReference.Combine(new DirectoryReference(projectDirectory), "Plugins");
		foreach (FileReference pluginFile in PluginsBase.EnumeratePlugins(projectFile))
		{
			string pluginDirectory = pluginFile.Directory.FullName;
			string helper = Path.Combine(pluginDirectory, "Scripts", "BootstrapScripts.cjs");
			if (string.Equals(pluginFile.GetFileNameWithoutExtension(), "Puerts", StringComparison.OrdinalIgnoreCase)
				&& pluginFile.IsUnderDirectory(projectPluginsDirectory)
				&& File.Exists(helper))
			{
				return pluginDirectory;
			}
		}

		return null;
	}

	[SuppressMessage("Design", "CA1031:Do not catch general exception types", Justification = "UAT commands convert process launch failures into a structured failure.")]
	private static string ResolveNodeOnPath()
	{
		string executable = OperatingSystem.IsWindows() ? "node.exe" : "node";
		string path = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
		foreach (string directory in path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
		{
			string candidate = Path.Combine(directory.Trim(), executable);
			if (File.Exists(candidate))
			{
				return candidate;
			}
		}

		throw new AutomationException(ExitCode.Error_MissingExecutable, "Node.js was not found on PATH. Install Node.js before verifying the Puerts script workspace.");
	}
}
