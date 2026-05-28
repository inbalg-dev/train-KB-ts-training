/**
 * `NotifierPort` — broadcasts user-visible notifications (Slack, email, log).
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19.
 */

/**
 * Notification envelope. `severity` follows the same vocabulary as
 * `SECURITY.md` CVSS v4.0 buckets so downstream renderers can colour-code
 * consistently.
 * @public
 */
export interface Notification {
  readonly subject: string;
  readonly body: string;
  readonly severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  readonly target: string;
}

/**
 * Notifier port.
 * @public
 */
export interface NotifierPort {
  /**
   * Sends a notification.
   * @param notification - Envelope to dispatch.
   * @returns Resolves when the adapter has handed the notification to its
   *          downstream (delivery confirmation is per-adapter).
   */
  send: (notification: Notification) => Promise<void>;
}
