import { simulatedSender } from "../adapters/email";
import { pool } from "../core/db";
import { log } from "../core/log";
import * as repo from "../repositories/notifications";
import { getSetting } from "../repositories/system";

const SEND_TIMEOUT_MS = 3000;

function withTimeout(work: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Email send timed out")), SEND_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Sends queued notifications. Only touches notification rows, never assignments. */
export async function deliverNotifications(filter: { leadId?: string; limit?: number } = {}) {
  const claimed = await repo.claimNotifications(pool(), { leadId: filter.leadId, limit: filter.limit ?? 100 });
  if (!claimed.length) return { sent: 0, failed: 0 };
  const sender = simulatedSender((await getSetting(pool(), "email_failure")) === "on");
  const results = await Promise.all(claimed.map(async (n) => {
    try {
      await withTimeout(sender.send(n));
      await repo.finishNotification(pool(), n.id, null);
      return true;
    } catch (error) {
      await repo.finishNotification(pool(), n.id, (error as Error).message);
      log("warn", "notification failed", { notificationId: n.id, leadId: n.leadId });
      return false;
    }
  }));
  const sent = results.filter(Boolean).length;
  return { sent, failed: results.length - sent };
}
