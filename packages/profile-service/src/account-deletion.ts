/**
 * Account Deletion — soft-delete + scheduled hard-delete (Requirement 8.3)
 *
 * Flow:
 *  1. Soft-delete: mark account as deleted, data immediately inaccessible.
 *  2. Hard-delete: after 30 days, permanently purge all data and send confirmation.
 */

const HARD_DELETE_DELAY_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

interface DeletionRecord {
  userId: string;
  email: string;
  softDeletedAt: Date;
  hardDeleteScheduledAt: Date;
  hardDeleted: boolean;
}

// Simulates a deletion queue (in production: a database table + scheduled job)
const deletionQueue = new Map<string, DeletionRecord>();

// Simulates the soft-deleted user store (data inaccessible but not yet purged)
const softDeletedUsers = new Set<string>();

/**
 * Initiates account deletion for a user.
 * - Immediately marks the account as soft-deleted (data inaccessible).
 * - Schedules hard-delete after 30 days.
 */
export function initiateAccountDeletion(userId: string, email: string): DeletionRecord {
  const now = new Date();
  const record: DeletionRecord = {
    userId,
    email,
    softDeletedAt: now,
    hardDeleteScheduledAt: new Date(now.getTime() + HARD_DELETE_DELAY_MS),
    hardDeleted: false,
  };

  softDeletedUsers.add(userId);
  deletionQueue.set(userId, record);

  // Schedule hard-delete (in production this would be a cron job / SQS message)
  setTimeout(() => {
    executeHardDelete(userId);
  }, HARD_DELETE_DELAY_MS);

  return record;
}

/**
 * Executes the hard-delete: permanently removes all user data and sends confirmation.
 */
export function executeHardDelete(userId: string): void {
  const record = deletionQueue.get(userId);
  if (!record || record.hardDeleted) return;

  // Purge from all stores (in production: DELETE from all DB tables + S3 objects)
  softDeletedUsers.delete(userId);
  record.hardDeleted = true;
  deletionQueue.set(userId, record);

  // Send confirmation email (simulated)
  sendDeletionConfirmationEmail(record.email, userId);
}

/**
 * Checks whether a user account has been soft-deleted (data inaccessible).
 */
export function isAccountSoftDeleted(userId: string): boolean {
  return softDeletedUsers.has(userId);
}

/**
 * Simulates sending a deletion confirmation email.
 * In production: integrate with SES / SendGrid.
 */
function sendDeletionConfirmationEmail(email: string, userId: string): void {
  // Production: send actual email via email service
  console.log(`[AccountDeletion] Confirmation email sent to ${email} for userId ${userId}`);
}

/**
 * Returns the deletion record for a user (for audit/support purposes).
 */
export function getDeletionRecord(userId: string): DeletionRecord | undefined {
  return deletionQueue.get(userId);
}
