import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { readTextOrNull } from "./util.mjs";

function safeReadJson(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

export function detectGitRemote(dir) {
  try {
    const url = execFileSync("git", ["remote", "get-url", "origin"], {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const httpsMatch = url.match(/^https?:\/\/[^/]+\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
    if (httpsMatch) return { owner: httpsMatch[1], repo: httpsMatch[2] };
    const sshMatch = url.match(/^(?:ssh:\/\/)?git@[^:/]+[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
    if (sshMatch) return { owner: sshMatch[1], repo: sshMatch[2] };
  } catch {
    // No git or no origin remote; callers fall back to placeholders.
  }
  return null;
}

export function detectStack(dir) {
  const pkg = existsSync(path.join(dir, "package.json"))
    ? safeReadJson(path.join(dir, "package.json"))
    : null;
  const languages = [];
  const hasTs =
    existsSync(path.join(dir, "tsconfig.json")) ||
    Boolean(pkg && (pkg.devDependencies?.typescript || pkg.dependencies?.typescript));
  if (existsSync(path.join(dir, "package.json")) || hasTs) {
    languages.push(hasTs ? "typescript" : "javascript");
  }
  if (existsSync(path.join(dir, "Cargo.toml"))) languages.push("rust");
  if (existsSync(path.join(dir, "go.mod"))) languages.push("go");
  if (
    existsSync(path.join(dir, "pyproject.toml")) ||
    existsSync(path.join(dir, "requirements.txt"))
  ) {
    languages.push("python");
  }

  let packageManager = null;
  const packageManagerField = pkg?.packageManager;
  if (typeof packageManagerField === "string") {
    const name = packageManagerField.split("@")[0];
    if (["pnpm", "npm", "yarn", "bun"].includes(name)) packageManager = name;
  }
  if (!packageManager) {
    if (existsSync(path.join(dir, "pnpm-lock.yaml"))) packageManager = "pnpm";
    else if (existsSync(path.join(dir, "yarn.lock"))) packageManager = "yarn";
    else if (existsSync(path.join(dir, "package-lock.json"))) packageManager = "npm";
    else if (existsSync(path.join(dir, "bun.lockb"))) packageManager = "bun";
  }
  if (!packageManager && pkg) packageManager = "npm";

  let nodeVersion = "";
  const nvmrc = readTextOrNull(path.join(dir, ".nvmrc"));
  if (nvmrc && nvmrc.trim()) nodeVersion = nvmrc.trim().replace(/^v/, "");
  else if (existsSync(path.join(dir, ".node-version"))) {
    const value = readTextOrNull(path.join(dir, ".node-version"));
    if (value && value.trim()) nodeVersion = value.trim().replace(/^v/, "");
  }

  const workflows = [];
  if (existsSync(path.join(dir, ".github/workflows"))) {
    try {
      for (const entry of readdirSafe(path.join(dir, ".github/workflows"))) {
        if (entry.endsWith(".yml") || entry.endsWith(".yaml")) workflows.push(entry);
      }
    } catch {
      // ignore
    }
  }

  const scripts = pkg && typeof pkg.scripts === "object" ? Object.keys(pkg.scripts) : [];
  const hasDockerfile =
    existsSync(path.join(dir, "Dockerfile")) || existsSync(path.join(dir, "docker-compose.yml"));
  const deployProviders = [];
  if (existsSync(path.join(dir, "railway.json")) || existsSync(path.join(dir, "railway.toml"))) {
    deployProviders.push("railway");
  }
  if (existsSync(path.join(dir, "fly.toml"))) deployProviders.push("fly");
  if (existsSync(path.join(dir, "vercel.json"))) deployProviders.push("vercel");

  const recommendedPreset = packageManager === "pnpm" ? "pnpm" : "generic";

  return {
    packageManager,
    languages,
    nodeVersion,
    hasPackageJson: Boolean(pkg),
    packageName: pkg?.name ?? null,
    scripts,
    workflows,
    hasDockerfile,
    deployProviders,
    recommendedPreset,
  };
}

function readdirSafe(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
