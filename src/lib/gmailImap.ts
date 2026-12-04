import tls from "node:tls";
import type { SignupRecord } from "./signups";
import { DEFAULT_NOTIFY_EMAIL } from "./notify";

function getTlsOptions() {
  const getCa = (tls as unknown as {
    getCACertificates?: (type: "default" | "system") => string[];
  }).getCACertificates;

  if (typeof getCa === "function") {
    return {
      servername: "imap.gmail.com",
      ca: [...getCa("default"), ...getCa("system")],
    };
  }
  return { servername: "imap.gmail.com" };
}

function getGmailCredentials(): { user: string; pass: string } | null {
  const pass = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "");
  if (!pass) return null;
  const user = process.env.GMAIL_USER?.trim() || DEFAULT_NOTIFY_EMAIL;
  return { user, pass };
}

function sanitizeImapQuoted(value: string): string {
  return value.replace(/[\r\n"\\]/g, "").trim();
}

async function withImap<T>(
  run: (exec: (cmd: string) => Promise<string>) => Promise<T>
): Promise<T> {
  const creds = getGmailCredentials();
  if (!creds) {
    throw new Error("Gmail credentials not configured");
  }

  return new Promise<T>((resolve, reject) => {
    const socket = tls.connect(993, "imap.gmail.com", getTlsOptions());
    let buffer = "";
    let tagCounter = 0;
    let settled = false;

    let currentTag: string | null = null;
    let currentResolve: ((res: string) => void) | null = null;
    let currentReject: ((err: Error) => void) | null = null;
    let greetingResolve: (() => void) | null = null;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error("Gmail IMAP timeout"));
      }
    }, 10000);

    const cleanup = () => {
      clearTimeout(timer);
      if (!socket.destroyed) socket.end();
    };

    const waitForGreeting = () =>
      new Promise<void>((res) => {
        if (/\* OK [^\r\n]*\r\n/.test(buffer)) {
          buffer = "";
          res();
        } else {
          greetingResolve = res;
        }
      });

    const exec = (cmd: string) =>
      new Promise<string>((res, rej) => {
        tagCounter += 1;
        const tag = `F${tagCounter}`;
        currentTag = tag;
        currentResolve = res;
        currentReject = rej;
        buffer = "";
        socket.write(`${tag} ${cmd}\r\n`);
      });

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");

      if (greetingResolve && /\* OK [^\r\n]*\r\n/.test(buffer)) {
        const gRes = greetingResolve;
        greetingResolve = null;
        buffer = "";
        gRes();
        return;
      }

      if (currentTag) {
        const tagPattern = new RegExp(
          `(?:^|\\r\\n)${currentTag} (OK|NO|BAD) [^\\r\\n]*\\r\\n`
        );
        const match = buffer.match(tagPattern);
        if (match) {
          const status = match[1];
          const output = buffer;
          const res = currentResolve;
          const rej = currentReject;
          currentTag = null;
          currentResolve = null;
          currentReject = null;
          buffer = "";
          if (status === "OK") {
            res?.(output);
          } else {
            rej?.(new Error(`IMAP ${status}: ${match[0].trim()}`));
          }
        }
      }
    });

    socket.on("error", (err) => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(err);
      }
    });

    socket.once("secureConnect", async () => {
      try {
        await waitForGreeting();
        await exec(
          `LOGIN "${sanitizeImapQuoted(creds.user)}" "${sanitizeImapQuoted(
            creds.pass
          )}"`
        );
        const result = await run(exec);
        try {
          await exec("LOGOUT");
        } catch {}
        if (!settled) {
          settled = true;
          cleanup();
          resolve(result);
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });
  });
}

function parseFetchRecords(raw: string): SignupRecord[] {
  const blocks = raw.split(/\r\n\* \d+ FETCH \(|^\* \d+ FETCH \(/);
  const byEmail = new Map<string, SignupRecord>();

  for (const block of blocks) {
    if (!block.trim()) continue;
    const uidMatch = block.match(/\bUID (\d+)\b/i);
    // Unfold RFC 5322 continuation lines before matching headers
    const unfolded = block.replace(/\r\n[ \t]+/g, " ");
    const subjMatch = unfolded.match(/Subject:\s*New Flow signup:\s*([^\r\n]+)/i);
    if (!subjMatch) continue;

    const email = subjMatch[1].trim().toLowerCase();
    if (!email || !email.includes("@")) continue;

    const dateMatch = unfolded.match(/Date:\s*([^\r\n]+)/i);
    let joinedAt = new Date().toISOString();
    if (dateMatch) {
      const parsed = new Date(dateMatch[1].trim());
      if (!Number.isNaN(parsed.getTime())) {
        joinedAt = parsed.toISOString();
      }
    }

    const uid = uidMatch ? uidMatch[1] : email;
    const record: SignupRecord = {
      id: `gmail-${uid}`,
      email,
      joinedAt,
      notificationStatus: "sent",
      notificationDetail: `Synced from ${process.env.FLOW_NOTIFY_EMAIL?.trim() || DEFAULT_NOTIFY_EMAIL}`,
    };

    const prev = byEmail.get(email);
    if (!prev || new Date(record.joinedAt).getTime() < new Date(prev.joinedAt).getTime()) {
      byEmail.set(email, record);
    }
  }

  return [...byEmail.values()].sort(
    (a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime()
  );
}

export async function fetchSignupsFromGmail(): Promise<SignupRecord[] | null> {
  if (!getGmailCredentials()) return null;

  try {
    return await withImap(async (exec) => {
      await exec("EXAMINE INBOX");
      const searchOut = await exec('UID SEARCH SUBJECT "New Flow signup:"');
      const match = searchOut.match(/\* SEARCH([^\r\n]*)/);
      const uids = (match?.[1] || "").trim().split(/\s+/).filter(Boolean);
      if (uids.length === 0) return [];

      // Fetch newest 250 matches at most per call.
      const slice = uids.slice(-250);
      const fetchOut = await exec(
        `UID FETCH ${slice.join(",")} (UID BODY[HEADER.FIELDS (SUBJECT DATE)])`
      );
      return parseFetchRecords(fetchOut);
    });
  } catch {
    return null;
  }
}

export async function checkEmailInGmail(email: string): Promise<boolean> {
  if (!getGmailCredentials()) return false;
  const safeEmail = sanitizeImapQuoted(email.trim().toLowerCase());
  if (!safeEmail) return false;

  try {
    return await withImap(async (exec) => {
      await exec("EXAMINE INBOX");
      const searchOut = await exec(
        `UID SEARCH SUBJECT "New Flow signup: ${safeEmail}"`
      );
      const match = searchOut.match(/\* SEARCH([^\r\n]*)/);
      const uids = (match?.[1] || "").trim().split(/\s+/).filter(Boolean);
      if (uids.length === 0) return false;

      // Verify exact email match in Subject so substrings don't false-match.
      const fetchOut = await exec(
        `UID FETCH ${uids.join(",")} (UID BODY[HEADER.FIELDS (SUBJECT)])`
      );
      const parsed = parseFetchRecords(fetchOut);
      return parsed.some((item) => item.email === safeEmail);
    });
  } catch {
    return false;
  }
}

export async function deleteEmailFromGmail(email: string): Promise<boolean> {
  if (!getGmailCredentials()) return false;
  const safeEmail = sanitizeImapQuoted(email.trim().toLowerCase());
  if (!safeEmail) return false;

  try {
    return await withImap(async (exec) => {
      await exec("SELECT INBOX");
      const searchOut = await exec(
        `UID SEARCH SUBJECT "New Flow signup: ${safeEmail}"`
      );
      const match = searchOut.match(/\* SEARCH([^\r\n]*)/);
      const uids = (match?.[1] || "").trim().split(/\s+/).filter(Boolean);
      if (uids.length === 0) return false;

      const fetchOut = await exec(
        `UID FETCH ${uids.join(",")} (UID BODY[HEADER.FIELDS (SUBJECT)])`
      );
      const blocks = fetchOut.split(/\r\n\* \d+ FETCH \(|^\* \d+ FETCH \(/);
      const exactUids: string[] = [];
      for (const b of blocks) {
        const uidM = b.match(/\bUID (\d+)\b/i);
        const subjM = b.replace(/\r\n[ \t]+/g, " ").match(/Subject:\s*New Flow signup:\s*([^\r\n]+)/i);
        if (uidM && subjM && subjM[1].trim().toLowerCase() === safeEmail) {
          exactUids.push(uidM[1]);
        }
      }
      if (exactUids.length === 0) return false;

      try {
        await exec(`UID MOVE ${exactUids.join(",")} "[Gmail]/Trash"`);
      } catch {
        await exec(`UID STORE ${exactUids.join(",")} +FLAGS (\\Deleted)`);
        await exec("EXPUNGE");
      }
      return true;
    });
  } catch {
    return false;
  }
}
