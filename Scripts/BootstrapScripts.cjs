#!/usr/bin/env node
// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.
// Keep the project-owned Scripts workspace ready before UBT builds a target.
"use strict";

const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const projectDirectory = process.argv[2] ? path.resolve(process.argv[2]) : null;
const pluginDirectory = process.argv[3] ? path.resolve(process.argv[3]) : null;
const engineDirectory = process.argv[4] && !process.argv[4].startsWith("--") ? path.resolve(process.argv[4]) : null;
const generateTypings = process.argv.includes("--generate-typings");
const afterBuildIndex = process.argv.indexOf("--after-build");
const afterBuildTargetType = afterBuildIndex >= 0 ? (process.argv[afterBuildIndex + 1] ?? "") : null;
const isAfterBuild = afterBuildIndex >= 0;
if (!projectDirectory || !pluginDirectory) {
	console.error("Usage: node BootstrapScripts.cjs <ProjectDirectory> <PluginDirectory> [EngineDirectory] [--generate-typings | --after-build <TargetType>]");
	process.exit(2);
}
if (isAfterBuild && afterBuildTargetType.toLowerCase() !== "editor") {
	process.exit(0);
}

const scriptsDirectory = path.join(projectDirectory, "Scripts");
const packageJson = path.join(scriptsDirectory, "package.json");
if (!fs.existsSync(packageJson)) {
	process.exit(0);
}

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
	if (result.error || result.status !== 0) {
		console.error(`Puerts: npm ${args.join(" ")} failed. Ensure Node.js/npm is installed and available on PATH.`);
		process.exit(result.status ?? 1);
	}
}

function verifyTypeScript(requireEditorBuild) {
	const missingTyping = requiredTypingFiles.filter(file => !fs.existsSync(path.join(typingDirectory, file)));
	if (missingTyping.length > 0) {
		console.error(
			`Puerts: cannot type-check Scripts because generated declarations are missing: ${missingTyping.join(", ")}. Build the Editor target first.`
		);
		return false;
	}
	const requiredEditor = requireEditorBuild ? findEditorReceipt() : null;
	if (requireEditorBuild && !requiredEditor.exists) {
		console.error(
			`Puerts: cannot type-check the Editor build because its target receipt is missing: ${requiredEditor.path}. Build the Editor target first.`
		);
		return false;
	}
	runNpm(["run", "type-check"], "checking project TypeScript types");
	return true;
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

function emitTypingResult(status, details) {
	const outcome = { status };
	for (const key of ["reason", "fileCount"]) {
		if (details[key] !== undefined) {
			outcome[key] = details[key];
		}
	}
	console.log("Puerts RESULT_JSON: " + JSON.stringify(outcome));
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
		emitTypingResult("skipped", { reason: "editor-build-missing", mode, editorReceipt });
		return;
	}
	const inputs = collectTypingInputs();
	const missingBefore = requiredTypingFiles.filter(file => !fs.existsSync(path.join(typingDirectory, file)));
	const storedInputs = readTypingStamp();
	if (missingBefore.length === 0 && storedInputs?.fingerprint === inputs.fingerprint) {
		console.log("Puerts: Typing is up to date (reflection inputs unchanged); skipping editor launch.");
		emitTypingResult("skipped", { reason: "up-to-date", mode, fingerprint: inputs.fingerprint });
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
		});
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
			emitTypingResult("failed", { reason: "generator-failed", mode, error: reason, editorLog: logPath });
			process.exit(1);
		}
	} else if (!refreshed) {
		console.error(`Puerts: Puerts.Gen exited with 0 but Typing was not refreshed (${missingFiles.length > 0 ? "missing: " + missingFiles.join(", ") : "files were not rewritten"}). Editor log: ${logPath}`);
		printLogTail(logPath);
		emitTypingResult("failed", { reason: "declarations-not-refreshed", mode, error: "declarations-not-refreshed", editorLog: logPath });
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
	});
}

if (process.argv.includes("--verify-types")) {
	if (!verifyTypeScript(process.argv.includes("--require-editor"))) {
		process.exit(1);
	}
	process.exit(0);
}

const packageLockTime = fs.existsSync(packageLockFile) ? fs.statSync(packageLockFile).mtimeMs : 0;
const installedLockTime = fs.existsSync(installedLockFile) ? fs.statSync(installedLockFile).mtimeMs : -1;
const needsInstall = !fs.existsSync(nodeModulesDirectory)
	|| !fs.existsSync(installedLockFile)
	|| packageLockTime > installedLockTime;

if (needsInstall) {
	runNpm(["ci"], "installing Scripts npm dependencies (npm ci)");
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
	runNpm(["run", "build"], "building project TypeScript runtime (npm run build)");
	if (!fs.existsSync(mainJavaScript)) {
		console.error("Puerts: npm run build finished without producing Scripts/JavaScript/Main.js.");
		process.exit(1);
	}
	if (!fs.existsSync(buildStamp)) {
		console.error("Puerts: npm run build finished without producing Scripts/JavaScript/.puerts-build-stamp.");
		process.exit(1);
	}
} else {
	console.log("Puerts: Scripts runtime is up to date.");
}

if (generateTypings || isAfterBuild) {
	generateTypingsWithEditor(generateTypings ? "generate-project-files" : "after-build");
}
