import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  checkEmailInGmail,
  deleteEmailFromGmail,
  fetchSignupsFromGmail,
} from "./gmailImap";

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
    // Read-only filesystems (e.g. serverless) skip local disk writes; Gmail IMAP carries durable state.
  }
}

export async function listSignups(): Promise<SignupRecord[]> {
  const [fromDisk, fromGmail] = await Promise.all([
    readDisk(),
    fetchSignupsFromGmail(),
  ]);

  const localList = fromDisk ?? globalStore.__flowSignups ?? [];
  const mergedByEmail = new Map<string, SignupRecord>();

  // Seed with local records first
  for (const item of localList) {
    mergedByEmail.set(item.email.toLowerCase(), item);
  }

  // Merge durable Gmail inbox records so local and live serverless instances share the same truth
  if (fromGmail) {
    for (const gmailItem of fromGmail) {
      const key = gmailItem.email.toLowerCase();
      const existing = mergedByEmail.get(key);
      if (!existing || existing.notificationStatus !== "sent") {
        mergedByEmail.set(key, gmailItem);
      } else {
        // Keep earliest recorded timestamp if both exist
        const earlier =
          new Date(gmailItem.joinedAt).getTime() <
          new Date(existing.joinedAt).getTime()
            ? gmailItem.joinedAt
            : existing.joinedAt;
        mergedByEmail.set(key, {
          ...existing,
          joinedAt: earlier,
        });
      }
    }
  }

  const combined = [...mergedByEmail.values()].sort(
    (a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime()
  );

  globalStore.__flowSignups = combined;
  return combined;
}

export async function addOrGetSignup(
  email: string
): Promise<{ record: SignupRecord; duplicate: boolean; total: number }> {
  const normalized = email.trim().toLowerCase();
  const existingList = (await readDisk()) ?? globalStore.__flowSignups ?? [];

  const localMatch = existingList.find((item) => item.email === normalized);
  if (localMatch) {
    globalStore.__flowSignups = existingList;
    return { record: localMatch, duplicate: true, total: existingList.length };
  }

  // Check Gmail inbox as durable cross-instance source of truth before creating a duplicate signup
  const existsInGmail = await checkEmailInGmail(normalized);
  if (existsInGmail) {
    const existingRecord: SignupRecord = {
      id: `gmail-${normalized}`,
      email: normalized,
      joinedAt: new Date().toISOString(),
      notificationStatus: "sent",
      notificationDetail: "Already registered in Gmail inbox",
    };
    return {
      record: existingRecord,
      duplicate: true,
      total: existingList.length + 1,
    };
  }

  const created: SignupRecord = {
    id: crypto.randomUUID(),
    email: normalized,
    joinedAt: new Date().toISOString(),
    notificationStatus: "pending_smtp_config",
    notificationDetail: "Processing alert",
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

export async function removeSignup(params: {
  id?: string;
  email?: string;
}): Promise<boolean> {
  const existingList = (await readDisk()) ?? globalStore.__flowSignups ?? [];
  const targetEmail = params.email?.trim().toLowerCase();
  const targetId = params.id?.trim();

  const matchingLocal = existingList.find(
    (item) =>
      (targetId && item.id === targetId) ||
      (targetEmail && item.email === targetEmail)
  );
  const emailToDelete = targetEmail || matchingLocal?.email;

  const next = existingList.filter((item) => {
    if (targetId && item.id === targetId) return false;
    if (emailToDelete && item.email === emailToDelete) return false;
    return true;
  });

  const localRemoved = next.length !== existingList.length;
  if (localRemoved) {
    globalStore.__flowSignups = next;
    await writeDisk(next);
  }

  let gmailRemoved = false;
  if (emailToDelete) {
    gmailRemoved = await deleteEmailFromGmail(emailToDelete);
  }

  return localRemoved || gmailRemoved;
}
