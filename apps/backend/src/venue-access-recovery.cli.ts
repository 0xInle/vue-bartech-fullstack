import { config } from "dotenv";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

config({ path: resolve(fileURLToPath(new URL("../../../.env.local", import.meta.url))) });

const apiUrl = process.env.SUPPORT_API_URL?.replace(/\/$/u, "");
const appOrigin = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : undefined;
if (!apiUrl || !appOrigin) throw new Error("Задайте SUPPORT_API_URL и APP_ORIGIN в .env.local");
const requestOrigin = appOrigin;
if (!requestOrigin) throw new Error("Задайте APP_ORIGIN в .env.local");
const base = new URL(apiUrl);

async function readValue(label: string, secret = false): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error("Команда требует интерактивный терминал");
  process.stdout.write(label);
  if (!secret) {
    const reader = createInterface({ input: process.stdin, output: process.stdout });
    const value = await reader.question("");
    reader.close();
    return value.trim();
  }
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  return new Promise((resolveValue, reject) => {
    let value = "";
    const finish = (error?: Error) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("data", onData);
      process.stdout.write("\n");
      if (error) reject(error);
      else resolveValue(value);
    };
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") return finish(new Error("Операция отменена"));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += character;
      }
    };
    process.stdin.on("data", onData);
  });
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(new URL(path, base), {
    ...init,
    headers: { origin: requestOrigin, ...init?.headers },
  });
}

async function requireSuccess(response: Response): Promise<void> {
  if (!response.ok) throw new Error(`Запрос отклонён сервером (HTTP ${response.status})`);
}

async function main(): Promise<void> {
  const csrfResponse = await request("/api/v1/identity/csrf");
  await requireSuccess(csrfResponse);
  const csrfBody = (await csrfResponse.json()) as { token: string };
  const csrfCookie = csrfResponse.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("indiebar_csrf="));
  if (!csrfCookie) throw new Error("Сервер не выдал CSRF-cookie");
  const cookie = csrfCookie.split(";", 1)[0]!;
  const email = await readValue("Email внутреннего аккаунта: ");
  const password = await readValue("Пароль внутреннего аккаунта: ", true);
  const login = await request("/api/v1/internal-auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-csrf-token": csrfBody.token },
    body: JSON.stringify({ email, password }),
  });
  await requireSuccess(login);
  const sessionCookie = login.headers
    .getSetCookie()
    .find(
      (value) =>
        value.startsWith("indiebar_internal_session=") ||
        value.startsWith("__Host-indiebar_internal_session="),
    );
  if (!sessionCookie) throw new Error("Сервер не выдал внутреннюю сессию");
  const sessionCookieValue = sessionCookie.split(";", 1)[0]!;
  const requestId = await readValue("ID подтверждённого обращения: ");
  const companyId = await readValue("ID компании: ");
  const venueId = await readValue("ID заведения: ");
  const userId = await readValue("ID действующего сотрудника: ");
  const reason = await readValue("Основание решения: ");
  const result = await request("/api/v1/support/venue-access-recovery", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `${cookie}; ${sessionCookieValue}`,
      "x-csrf-token": csrfBody.token,
    },
    body: JSON.stringify({ requestId, companyId, venueId, userId, reason }),
  });
  await requireSuccess(result);
  await request("/api/v1/internal-auth/logout", {
    method: "POST",
    headers: {
      cookie: `${cookie}; ${sessionCookieValue}`,
      "x-csrf-token": csrfBody.token,
    },
  });
  console.log("Назначение выполнено.");
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Не удалось выполнить команду"}\n`,
  );
  process.exitCode = 1;
});
