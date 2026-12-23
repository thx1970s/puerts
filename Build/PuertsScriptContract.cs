// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

using System.Text.Json;
using System.Text.Json.Serialization;

namespace Puerts.Automation;

#pragma warning disable CA1812 // Instantiated by System.Text.Json.
internal sealed record PuertsScriptCheck(string Id, string Status, string Detail);

internal sealed class PuertsScriptResult
{
	public string Contract { get; init; } = string.Empty;

	public int SchemaVersion { get; init; }

	public string Operation { get; init; } = string.Empty;

	public string Status { get; init; } = string.Empty;

	public string? Reason { get; init; }

	public List<PuertsScriptCheck> Checks { get; init; } = [];

	public string? Error { get; init; }

	public Dictionary<string, JsonElement>? Details { get; init; }
}

internal sealed class PuertsScriptUatResult
{
	public string Contract { get; init; } = string.Empty;

	public int SchemaVersion { get; init; }

	public string Operation { get; init; } = string.Empty;

	public int NativeExitCode { get; init; }

	public bool NativeExitCodeAccepted { get; init; }

	public string Outcome { get; init; } = string.Empty;

	public string ScriptResultPath { get; init; } = string.Empty;

	public JsonElement? ScriptResult { get; init; }

	public List<string> Errors { get; init; } = [];
}
#pragma warning restore CA1812

internal static class PuertsScriptContract
{
	public const string ContractName = "puerts.script-operation";
	public const int SchemaVersion = 1;

	private static readonly JsonSerializerOptions s_inputOptions = new()
	{
		PropertyNameCaseInsensitive = true,
		ReadCommentHandling = JsonCommentHandling.Disallow,
		UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
	};

	private static readonly JsonSerializerOptions s_outputOptions = new()
	{
		PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
		WriteIndented = true,
	};

	public static string ResultPath(string projectDirectory, string operation)
	{
		return Path.Combine(projectDirectory, "Saved", "Logs", "Puerts", operation + ".json");
	}

	public static string UatResultPath(string projectDirectory, string operation)
	{
		return Path.Combine(projectDirectory, "Saved", "Logs", "Puerts", operation + ".uat.json");
	}

	public static void WriteUatResult(string path, PuertsScriptUatResult result)
	{
		File.WriteAllText(path, JsonSerializer.Serialize(result, s_outputOptions));
	}

	public static PuertsScriptResult ReadAndValidate(string path, string operation, Action<string> onError)
	{
		PuertsScriptResult? result;
		try
		{
			using FileStream stream = File.OpenRead(path);
			result = JsonSerializer.Deserialize<PuertsScriptResult>(stream, s_inputOptions);
		}
		catch (Exception exception) when (exception is IOException or JsonException or UnauthorizedAccessException)
		{
			onError($"Puerts result file could not be read: {path}: {exception.Message}");
			return new PuertsScriptResult { Status = "missing-or-invalid" };
		}

		if (result is null
			|| !string.Equals(result.Contract, ContractName, StringComparison.Ordinal)
			|| result.SchemaVersion != SchemaVersion
			|| !string.Equals(result.Operation, operation, StringComparison.Ordinal)
			|| !IsKnownStatus(result.Status)
			|| result.Checks is null
			|| result.Checks.Any(check => check is null))
		{
			onError($"Puerts returned an incompatible or malformed result file: {path}");
			return new PuertsScriptResult { Status = "invalid" };
		}
		return result;
	}

	public static bool IsSuccessful(
		PuertsScriptResult result,
		string operation,
		Action<string> onError)
	{
		if (!string.Equals(result.Status, "succeeded", StringComparison.Ordinal))
		{
			onError($"Puerts reported {result.Status} ({result.Reason ?? "no reason"}).");
			return false;
		}
		if (!string.Equals(operation, "verify-types", StringComparison.Ordinal))
		{
			return true;
		}
		foreach (PuertsScriptCheck check in result.Checks)
		{
			if (!string.Equals(check.Status, "passed", StringComparison.Ordinal))
			{
				onError($"Puerts verification check {check.Id} reported {check.Status}.");
				return false;
			}
		}
		if (!result.Checks.Any(check => string.Equals(check.Id, "types-checked", StringComparison.Ordinal)))
		{
			onError("Puerts verification result has no completed type-check evidence.");
			return false;
		}
		return true;
	}

	public static JsonElement? ReadRawResult(string path)
	{
		try
		{
			using JsonDocument document = JsonDocument.Parse(File.ReadAllText(path));
			return document.RootElement.Clone();
		}
		catch (Exception exception) when (exception is IOException or JsonException or UnauthorizedAccessException)
		{
			return null;
		}
	}

	private static bool IsKnownStatus(string status)
	{
		return status is "succeeded" or "skipped" or "deferred" or "failed";
	}
}
