#!/usr/bin/env node
// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.
// Keep the project-owned Scripts workspace ready before UBT builds a target.
"use strict";

const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const packageDirectory = path.resolve(__dirname, "..");

function argumentValue(flag) {
	const index = process.argv.indexOf(flag);
	return index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith("--")
		? process.argv[index + 1]
		: null;
}

function discoverProjectDirectory(startDirectory) {
	let directory = path.resolve(startDirectory);
	const visit = new Set();
	while (!visit.has(directory)) {
		visit.add(directory);
		const projects = fs.existsSync(directory)
			? fs.readdirSync(directory).filter(name => name.endsWith(".uproject"))
			: [];
		if (projects.length === 1) {
			return directory;
		}
		if (projects.length > 1) {
			throw new Error(`Multiple .uproject files found in ${directory}.`);
		}
		const parent = path.dirname(directory);
		if (parent === directory) {
			break;
		}
		directory = parent;
	}
	throw new Error(`No unique .uproject file was found above ${startDirectory}.`);
}

let pluginDirectory = argumentValue("--plugin") ?? (process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : null);
let projectDirectory = argumentValue("--project") ?? (process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : null);
let discoveryError = null;
if (process.argv.includes("--discover-project")) {
	pluginDirectory = packageDirectory;
	try {
		projectDirectory = discoverProjectDirectory(argumentValue("--discover-project") ?? pluginDirectory);
	} catch (error) {
		discoveryError = error;
	}
}
pluginDirectory = pluginDirectory ? path.resolve(pluginDirectory) : null;
projectDirectory = projectDirectory ? path.resolve(projectDirectory) : null;
const engineDirectory = argumentValue("--engine")
	? path.resolve(argumentValue("--engine"))
	: (process.argv[4] && !process.argv[4].startsWith("--") ? path.resolve(process.argv[4]) : null);
const generateTypings = process.argv.includes("--generate-typings");
const afterBuildIndex = process.argv.indexOf("--after-build");
const afterBuildTargetType = afterBuildIndex >= 0 ? (process.argv[afterBuildIndex + 1] ?? "") : null;
const isAfterBuild = afterBuildIndex >= 0;
const resultPath = (() => {
	const index = process.argv.indexOf("--result");
	return index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith("--")
		? path.resolve(process.argv[index + 1])
		: null;
})();

function writeResult(result) {
	const destination = resultPath ?? (projectDirectory ? path.join(
		projectDirectory,
		"Saved",
		"Logs",
		"Puerts",
		result.operation + ".json",
	) : null);
	if (!destination) {
		console.error("Puerts RESULT_JSON: " + JSON.stringify(result));
		return false;
	}
	let persisted = true;
	try {
		fs.mkdirSync(path.dirname(destination), { recursive: true });
		fs.writeFileSync(destination, JSON.stringify(result, null, 2) + "\n", "utf8");
	} catch (error) {
		persisted = false;
		console.error(`Puerts: could not write script operation result ${destination}: ${error.code ?? error.message}`);
	}
	console.error("Puerts RESULT_JSON: " + JSON.stringify(result));
	if (persisted) {
		console.log(`Puerts: Script operation result: ${destination}`);
	}
	return persisted;
}

if (discoveryError) {
	console.error(`Puerts: ${discoveryError.message}`);
	if (resultPath || pluginDirectory) {
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "bootstrap-scripts",
			status: "failed",
			reason: "project-discovery-failed",
			checks: [],
			error: discoveryError.message,
		});
	}
	process.exit(2);
}
if (!projectDirectory || !pluginDirectory) {
	const message = "Usage: node BootstrapScripts.cjs <ProjectDirectory> <PluginDirectory> [EngineDirectory] [--generate-typings | --after-build <TargetType>] [--result <path>]";
	console.error(message);
	if (resultPath) {
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "invalid-arguments",
			status: "failed",
			reason: "invalid-arguments",
			checks: [],
			error: message,
		});
	}
	process.exit(2);
}
if (isAfterBuild && afterBuildTargetType.toLowerCase() !== "editor") {
	if (projectDirectory) {
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "bootstrap-scripts",
			status: "skipped",
			reason: "non-editor-target",
			checks: [],
			details: { mode: "after-build", targetType: afterBuildTargetType },
		});
	}
	process.exit(0);
}

const scriptsDirectory = path.join(projectDirectory, "Scripts");
const packageJson = path.join(scriptsDirectory, "package.json");
const nodeModulesDirectory = path.join(scriptsDirectory, "node_modules");
const installedLockFile = path.join(nodeModulesDirectory, ".package-lock.json");
const packageLockFile = path.join(scriptsDirectory, "package-lock.json");
const outputDirectory = path.join(scriptsDirectory, "JavaScript");
const mainJavaScript = path.join(outputDirectory, "Main.js");
const buildStamp = path.join(outputDirectory, ".puerts-build-stamp");
const typingDirectory = path.join(scriptsDirectory, "Typing");
const typingStamp = path.join(typingDirectory, ".puerts-typing-inputs.json");
const requiredTypingFiles = ["ue/ue.d.ts", "ue/ue_bp.d.ts", "cpp/index.d.ts"];

function newestWriteTime(directory, filter, latest = 0) {
	if (!fs.existsSync(directory)) {
		return latest;
	}
	const stat = fs.statSync(directory, { throwIfNoEntry: false });
	if (!stat?.isDirectory()) {
		return latest;
	}
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			if (!["node_modules", "Typing", "JavaScript", "dist", ".git"].includes(entry.name)) {
				latest = newestWriteTime(entryPath, filter, latest);
			}
		} else if (entry.isFile() && filter(entry.name)) {
			const entryTime = fs.statSync(entryPath).mtimeMs;
			if (entryTime > latest) {
				latest = entryTime;
			}
		}
	}
	return latest;
}

function collectSources(directory = scriptsDirectory, prefix = "", sources = []) {
	if (!fs.existsSync(directory)) {
		return sources;
	}
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			if (!["node_modules", "Typing", "JavaScript", "dist", ".git"].includes(entry.name)) {
				collectSources(path.join(directory, entry.name), relativePath, sources);
			}
		} else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
			sources.push(relativePath);
		}
	}
	return sources;
}

function readStampedSources() {
	if (!fs.existsSync(buildStamp)) {
		return null;
	}
	try {
		const state = JSON.parse(fs.readFileSync(buildStamp, "utf8"));
		return Array.isArray(state.sources) ? state.sources : null;
	} catch {
		return null;
	}
}

function newestInputTime() {
	let latest = 0;
	for (const configFile of ["package.json", "package-lock.json", "tsconfig.json", "vite.config.mts"]) {
		const configPath = path.join(scriptsDirectory, configFile);
		if (fs.existsSync(configPath)) {
			latest = Math.max(latest, fs.statSync(configPath).mtimeMs);
		}
	}
	latest = newestWriteTime(scriptsDirectory, name => name.endsWith(".ts"), latest);
	latest = newestWriteTime(path.join(pluginDirectory, "Content", "JavaScript"), () => true, latest);
	return latest;
}

function runNpm(args, description) {
	console.log(`Puerts: ${description}...`);
	const command = process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "npm";
	const commandArgs = process.platform === "win32"
		? ["/d", "/s", "/c", "npm " + args.join(" ")]
		: args;
	const result = spawnSync(command, commandArgs, {
		cwd: scriptsDirectory,
		stdio: "inherit",
	});
	return {
		passed: !result.error && result.status === 0,
		error: result.error?.code ?? result.error?.message ?? null,
		exitCode: result.status,
		signal: result.signal,
	};
}

function verifyTypeScript(requireEditorBuild) {
	const checks = [];
	if (!fs.existsSync(packageJson)) {
		console.error(`Puerts: cannot type-check Scripts because package.json is missing: ${packageJson}`);
		checks.push({
			id: "scripts-package-present",
			status: "failed",
			detail: `missing: ${packageJson}`,
		});
		return { passed: false, checks, reason: "scripts-package-missing" };
	}
	checks.push({
		id: "scripts-package-present",
		status: "passed",
		detail: packageJson,
	});
	const missingTyping = requiredTypingFiles.filter(file => !fs.existsSync(path.join(typingDirectory, file)));
	if (missingTyping.length > 0) {
		console.error(
			`Puerts: cannot type-check Scripts because generated declarations are missing: ${missingTyping.join(", ")}. Build the Editor target first.`
		);
		checks.push({
			id: "declarations-present",
			status: "failed",
			detail: `missing: ${missingTyping.join(", ")}`,
		});
		return {
			passed: false,
			checks,
			reason: "declarations-missing",
		};
	}
	checks.push({
		id: "declarations-present",
		status: "passed",
		detail: "required generated declarations exist",
	});
	const requiredEditor = requireEditorBuild ? findEditorReceipt() : null;
	if (requireEditorBuild && !requiredEditor.exists) {
		console.error(
			`Puerts: cannot type-check the Editor build because its target receipt is missing: ${requiredEditor.path}. Build the Editor target first.`
		);
		checks.push({ id: "editor-receipt-present", status: "failed", detail: `missing: ${requiredEditor.path}` });
		return { passed: false, checks, reason: "editor-receipt-missing" };
	}
	if (requiredEditor) {
		checks.push({ id: "editor-receipt-present", status: "passed", detail: requiredEditor.path });
	}
	const npmResult = runNpm(["run", "type-check"], "checking project TypeScript types");
	if (!npmResult.passed) {
		const detail = npmResult.error
			?? (npmResult.exitCode !== null
				? `npm exited with ${npmResult.exitCode}`
				: `npm terminated by ${npmResult.signal ?? "an unknown signal"}`);
		console.error(`Puerts: project TypeScript check failed (${detail}). Ensure Node.js/npm is installed and available on PATH.`);
		checks.push({ id: "types-checked", status: "failed", detail });
		return { passed: false, checks, reason: "types-check-failed" };
	}
	checks.push({ id: "types-checked", status: "passed", detail: "npm run type-check completed" });
	return { passed: true, checks, reason: null };
}

function findEditorReceipt() {
	const projectFiles = fs.readdirSync(projectDirectory).filter(name => name.endsWith(".uproject"));
	const projectFile = projectFiles.length === 1
		? path.join(projectDirectory, projectFiles[0])
		: path.join(projectDirectory, path.basename(projectDirectory) + ".uproject");
	const projectName = path.basename(projectFile, ".uproject");
	return {
		path: path.join(projectDirectory, "Binaries", "Win64", projectName + "Editor.target"),
		get exists() {
			return fs.existsSync(this.path);
		},
	};
}

function printLogTail(logPath) {
	if (!fs.existsSync(logPath)) {
		return;
	}
	const lines = fs.readFileSync(logPath, "utf8").trimEnd().split(/\r?\n/);
	for (const line of lines.slice(-20)) {
		console.error("  " + line.slice(0, 500));
	}
}

function collectTypingInputs() {
	const hash = crypto.createHash("sha256");
	let newestNativeHeader = 0;
	const excludedDirectories = new Set([
		".git", "Binaries", "Intermediate", "Saved", "DerivedDataCache",
		"node_modules", "Scripts", "Typing", "JavaScript", "dist", "ThirdParty",
	]);
	const nativeExtensions = new Set([".h", ".hpp", ".inl"]);
	const contentExtensions = new Set([".uasset", ".umap"]);
	function walk(directory) {
		for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
			const entryPath = path.join(directory, entry.name);
			if (entry.isDirectory()) {
				if (!excludedDirectories.has(entry.name)) {
					walk(entryPath);
				}
				continue;
			}
			if (!entry.isFile()) {
				continue;
			}
			const extension = path.extname(entry.name).toLowerCase();
			if (!nativeExtensions.has(extension) && !contentExtensions.has(extension)) {
				continue;
			}
			const stat = fs.statSync(entryPath);
			hash.update(path.relative(projectDirectory, entryPath).replaceAll("\\", "/"));
			hash.update(`\0${stat.size}\0${stat.mtimeMs}\n`);
			if (nativeExtensions.has(extension)) {
				newestNativeHeader = Math.max(newestNativeHeader, stat.mtimeMs);
			}
		}
	}
	walk(projectDirectory);
	return { fingerprint: hash.digest("hex"), newestNativeHeader };
}

function readTypingStamp() {
	if (!fs.existsSync(typingStamp)) {
		return null;
	}
	try {
		return JSON.parse(fs.readFileSync(typingStamp, "utf8"));
	} catch {
		return null;
	}
}

function emitTypingResult(status, details, operation = "generate-typings") {
	const result = {
		contract: "puerts.script-operation",
		schemaVersion: 1,
		operation,
		status,
		reason: details.reason ?? null,
		checks: [],
		details: Object.fromEntries(Object.entries(details).filter(([key]) => key !== "reason")),
	};
	if (!writeResult(result)) {
		console.error("Puerts: the script operation outcome could not be persisted.");
		process.exit(1);
	}
}

function generateTypingsWithEditor(mode) {
	const projectFiles = fs.readdirSync(projectDirectory).filter(name => name.endsWith(".uproject"));
	const projectFile = projectFiles.length === 1
		? path.join(projectDirectory, projectFiles[0])
		: path.join(projectDirectory, path.basename(projectDirectory) + ".uproject");
	const projectName = path.basename(projectFile, ".uproject");
	const editorReceipt = path.join(projectDirectory, "Binaries", "Win64", projectName + "Editor.target");
	const engineRoot = engineDirectory && path.basename(engineDirectory).toLowerCase() === "engine"
		? path.dirname(engineDirectory)
		: engineDirectory;
	const editorExecutable = engineDirectory
		? path.join(engineRoot, "Engine", "Binaries", "Win64", "UnrealEditor-Cmd.exe")
		: null;
	if (!engineDirectory || !editorExecutable || !fs.existsSync(editorExecutable) || !fs.existsSync(editorReceipt)) {
		console.log(`Puerts: Typing refresh skipped because no built Editor was found (${editorReceipt}). Build ${projectName}Editor, then run GenerateProjectFiles again.`);
		emitTypingResult("skipped", { reason: "editor-build-missing", mode, editorReceipt }, mode === "generate-project-files" ? "generate-typings" : "bootstrap-scripts");
		return;
	}
	const inputs = collectTypingInputs();
	const missingBefore = requiredTypingFiles.filter(file => !fs.existsSync(path.join(typingDirectory, file)));
	const storedInputs = readTypingStamp();
	if (missingBefore.length === 0 && storedInputs?.fingerprint === inputs.fingerprint) {
		console.log("Puerts: Typing is up to date (reflection inputs unchanged); skipping editor launch.");
		emitTypingResult("skipped", { reason: "up-to-date", mode, fingerprint: inputs.fingerprint }, mode === "generate-project-files" ? "generate-typings" : "bootstrap-scripts");
		return;
	}
	if (mode === "generate-project-files" && inputs.newestNativeHeader > fs.statSync(editorReceipt).mtimeMs + 1000) {
		console.log(`Puerts: Typing refresh deferred: native headers are newer than the existing Editor build (${editorReceipt}). Build ${projectName}Editor; its post-build step will refresh Typing.`);
		emitTypingResult("deferred", {
			reason: "editor-build-stale",
			mode,
			editorReceipt,
			newestNativeHeaderUtc: new Date(inputs.newestNativeHeader).toISOString(),
			fingerprint: inputs.fingerprint,
		}, "generate-typings");
		return;
	}

	const logDirectory = path.join(projectDirectory, "Saved", "Logs");
	const logPath = path.join(logDirectory, "Puerts.GenerateTypings.log");
	fs.mkdirSync(logDirectory, { recursive: true });
	const argumentsList = [
		projectFile,
		"-ExecCmds=Puerts.Gen EXIT",
		"-Unattended",
		"-NoSplash",
		"-NoSound",
		"-RenderOffscreen",
		"-StdOut",
		"-FullStdOutLogOutput",
	];
	console.log("Puerts: refreshing TypeScript declarations (incremental Puerts.Gen)...");
	const startedAt = Date.now();
	const logFd = fs.openSync(logPath, "w");
	let result;
	try {
		result = spawnSync(editorExecutable, argumentsList, {
			cwd: projectDirectory,
			stdio: ["ignore", logFd, logFd],
			timeout: 240000,
		});
	} finally {
		fs.closeSync(logFd);
	}

	const missingFiles = requiredTypingFiles.filter(file => !fs.existsSync(path.join(typingDirectory, file)));
	const declarationFiles = fs.existsSync(typingDirectory)
		? fs.readdirSync(typingDirectory, { recursive: true, withFileTypes: true })
			.filter(entry => entry.isFile() && entry.name.endsWith(".d.ts"))
			.map(entry => path.join(entry.parentPath, entry.name))
		: [];
	const newestWriteTime = declarationFiles.reduce((latest, file) => Math.max(latest, fs.statSync(file).mtimeMs), 0);
	const refreshed = missingFiles.length === 0 && newestWriteTime >= startedAt - 2000;
	if (refreshed && result.pid) {
		if (process.platform === "win32") {
			spawnSync("taskkill", ["/PID", String(result.pid), "/T", "/F"], { stdio: "ignore", timeout: 10000 });
		} else {
			try {
				process.kill(result.pid, "SIGKILL");
			} catch {
				// The editor already exited.
			}
		}
	}
	const timedOutButRefreshed = result.error?.code === "ETIMEDOUT" && refreshed;
	if (result.error || result.status !== 0) {
		if (!timedOutButRefreshed) {
			const reason = result.error
				? `${result.error.code ?? result.error.message}`
				: `exit code ${result.status}`;
			console.error(`Puerts: Typing generation failed (${reason}). Editor log: ${logPath}`);
			printLogTail(logPath);
			emitTypingResult("failed", { reason: "generator-failed", mode, error: reason, editorLog: logPath }, mode === "generate-project-files" ? "generate-typings" : "bootstrap-scripts");
			process.exit(1);
		}
	} else if (!refreshed) {
		console.error(`Puerts: Puerts.Gen exited with 0 but Typing was not refreshed (${missingFiles.length > 0 ? "missing: " + missingFiles.join(", ") : "files were not rewritten"}). Editor log: ${logPath}`);
		printLogTail(logPath);
		emitTypingResult("failed", { reason: "declarations-not-refreshed", mode, error: "declarations-not-refreshed", editorLog: logPath }, mode === "generate-project-files" ? "generate-typings" : "bootstrap-scripts");
		process.exit(1);
	}

	const updatedAt = new Date(newestWriteTime).toISOString();
	fs.writeFileSync(typingStamp, JSON.stringify({ fingerprint: inputs.fingerprint, updatedAt }) + "\n");
	console.log(`Puerts: TypeScript declarations refreshed incrementally (${declarationFiles.length} declaration files, latest write ${updatedAt}) in ${typingDirectory}. Editor log: ${logPath}`);
	emitTypingResult("succeeded", {
		mode,
		fileCount: declarationFiles.length,
		latestWriteUtc: updatedAt,
		typingDirectory,
		editorLog: logPath,
		fingerprint: inputs.fingerprint,
	}, mode === "generate-project-files" ? "generate-typings" : "bootstrap-scripts");
}

function verifyTypesOperation() {
	const verification = verifyTypeScript(process.argv.includes("--require-editor"));
	const result = {
		contract: "puerts.script-operation",
		schemaVersion: 1,
		operation: "verify-types",
		status: verification.passed ? "succeeded" : "failed",
		reason: verification.reason,
		checks: verification.checks,
	};
	const persisted = writeResult(result);
	if (!persisted || !verification.passed) {
		process.exit(1);
	}
	process.exit(0);
}

if (process.argv.includes("--verify-types")) {
	verifyTypesOperation();
}

if (!fs.existsSync(packageJson)) {
	writeResult({
		contract: "puerts.script-operation",
		schemaVersion: 1,
		operation: "bootstrap-scripts",
		status: "skipped",
		reason: "scripts-package-missing",
		checks: [],
	});
	process.exit(0);
}

const packageLockTime = fs.existsSync(packageLockFile) ? fs.statSync(packageLockFile).mtimeMs : 0;
const installedLockTime = fs.existsSync(installedLockFile) ? fs.statSync(installedLockFile).mtimeMs : -1;
const needsInstall = !fs.existsSync(nodeModulesDirectory)
	|| !fs.existsSync(installedLockFile)
	|| packageLockTime > installedLockTime;

if (needsInstall) {
	const npmResult = runNpm(["ci"], "installing Scripts npm dependencies (npm ci)");
	if (!npmResult.passed) {
		const detail = npmResult.error
			?? (npmResult.exitCode !== null
				? `npm exited with ${npmResult.exitCode}`
				: `npm terminated by ${npmResult.signal ?? "an unknown signal"}`);
		console.error(`Puerts: npm ci failed (${detail}). Ensure Node.js/npm is installed and available on PATH.`);
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "bootstrap-scripts",
			status: "failed",
			reason: "npm-ci-failed",
			checks: [{ id: "npm-ci", status: "failed", detail }],
		});
		process.exit(npmResult.exitCode ?? 1);
	}
}

const stampTime = fs.existsSync(buildStamp) ? fs.statSync(buildStamp).mtimeMs : -1;
const stampedSources = readStampedSources();
const currentSources = collectSources().sort();
const sourcesChanged = stampedSources === null
	|| stampedSources.length !== currentSources.length
	|| stampedSources.some((source, index) => source !== currentSources[index]);
const needsBuild = needsInstall
	|| !fs.existsSync(mainJavaScript)
	|| stampTime < 0
	|| sourcesChanged
	|| newestInputTime() > stampTime;

if (needsBuild) {
	const npmResult = runNpm(["run", "build"], "building project TypeScript runtime (npm run build)");
	if (!npmResult.passed) {
		const detail = npmResult.error
			?? (npmResult.exitCode !== null
				? `npm exited with ${npmResult.exitCode}`
				: `npm terminated by ${npmResult.signal ?? "an unknown signal"}`);
		console.error(`Puerts: npm run build failed (${detail}). Ensure Node.js/npm is installed and available on PATH.`);
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "bootstrap-scripts",
			status: "failed",
			reason: "npm-build-failed",
			checks: [{ id: "scripts-built", status: "failed", detail }],
		});
		process.exit(npmResult.exitCode ?? 1);
	}
	if (!fs.existsSync(mainJavaScript)) {
		console.error("Puerts: npm run build finished without producing Scripts/JavaScript/Main.js.");
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "bootstrap-scripts",
			status: "failed",
			reason: "runtime-output-missing",
			checks: [{ id: "runtime-output-present", status: "failed", detail: `missing: ${mainJavaScript}` }],
		});
		process.exit(1);
	}
	if (!fs.existsSync(buildStamp)) {
		console.error("Puerts: npm run build finished without producing Scripts/JavaScript/.puerts-build-stamp.");
		writeResult({
			contract: "puerts.script-operation",
			schemaVersion: 1,
			operation: "bootstrap-scripts",
			status: "failed",
			reason: "build-stamp-missing",
			checks: [{ id: "build-stamp-present", status: "failed", detail: `missing: ${buildStamp}` }],
		});
		process.exit(1);
	}
} else {
	console.log("Puerts: Scripts runtime is up to date.");
}

if (generateTypings || isAfterBuild) {
	generateTypingsWithEditor(generateTypings ? "generate-project-files" : "after-build");
} else {
	emitTypingResult("succeeded", {
		mode: "prebuild",
		installedDependencies: needsInstall,
		builtScripts: needsBuild,
	}, "bootstrap-scripts");
}
