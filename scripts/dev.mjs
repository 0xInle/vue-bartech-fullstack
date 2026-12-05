import { spawn } from "node:child_process";
import process from "node:process";

const packageManager = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const tasks = [
  ["web", ["--filter", "@indiebar/web", "dev"]],
  ["api", ["--filter", "@indiebar/backend", "dev"]],
  ["worker", ["--filter", "@indiebar/backend", "dev:worker"]],
];
const children = [];
let shuttingDown = false;

function stopChildren(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  }
}

for (const [name, args] of tasks) {
  const child = spawn(packageManager, args, {
    cwd: process.cwd(),
    shell: process.platform === "win32",
    stdio: "inherit",
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(`[${name}] Не удалось запустить процесс: ${error.message}`);
    process.exitCode = 1;
    stopChildren("SIGTERM");
  });
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    process.exitCode = code ?? (signal ? 1 : 0);
    stopChildren("SIGTERM");
  });
}

process.on("SIGINT", () => {
  process.exitCode = 130;
  stopChildren("SIGINT");
});
process.on("SIGTERM", () => {
  process.exitCode = 143;
  stopChildren("SIGTERM");
});
