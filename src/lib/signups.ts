import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export type NotificationStatus = "sent" | "pending_smtp_config" | "failed";

export interface SignupRecord {
  id: string;
  email: string;
  joinedAt: string;
  notificationStatus: NotificationStatus;
  notificationDetail: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "signups.json");

// Fallback in-memory mirror so serverless/read-only hosts keep state within warm instances.
const globalStore = globalThis as typeof globalThis & {
  __flowSignups?: SignupRecord[];
};

async function readDisk(): Promise<SignupRecord[] | null> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as SignupRecord[];
    }
    return [];
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") return [];
    return null;
  }
}

async function writeDisk(records: SignupRecord[]): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(records, null, 2), "utf8");
  } catch {
    // Ignore write errors on read-only serverless filesystems; memory mirror still holds data.
  }
}

export async function listSignups(): Promise<SignupRecord[]> {
  const fromDisk = await readDisk();
  const list = fromDisk ?? globalStore.__flowSignups ?? [];
  globalStore.__flowSignups = list;
  return [...list].sort(
    (a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime()
  );
}

export async function addOrGetSignup(
  email: string
): Promise<{ record: SignupRecord; duplicate: boolean; total: number }> {
  const normalized = email.trim().toLowerCase();
  const existingList = (await readDisk()) ?? globalStore.__flowSignups ?? [];

  const existing = existingList.find((item) => item.email === normalized);
  if (existing) {
    globalStore.__flowSignups = existingList;
    return { record: existing, duplicate: true, total: existingList.length };
  }

  const created: SignupRecord = {
    id: crypto.randomUUID(),
    email: normalized,
    joinedAt: new Date().toISOString(),
    notificationStatus: "pending_smtp_config",
    notificationDetail: "Awaiting delivery attempt",
  };

  const next = [created, ...existingList];
  globalStore.__flowSignups = next;
  await writeDisk(next);

  return { record: created, duplicate: false, total: next.length };
}

export async function updateSignupNotification(
  id: string,
  status: NotificationStatus,
  detail: string
): Promise<void> {
  const existingList = (await readDisk()) ?? globalStore.__flowSignups ?? [];
  const next = existingList.map((item) =>
    item.id === id
      ? { ...item, notificationStatus: status, notificationDetail: detail }
      : item
  );
  globalStore.__flowSignups = next;
  await writeDisk(next);
}

export async function removeSignupById(id: string): Promise<boolean> {
  const existingList = (await readDisk()) ?? globalStore.__flowSignups ?? [];
  const next = existingList.filter((item) => item.id !== id);
  if (next.length === existingList.length) return false;
  globalStore.__flowSignups = next;
  await writeDisk(next);
  return true;
}
