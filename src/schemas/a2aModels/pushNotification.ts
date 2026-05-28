/**
 * A2A v0.3.x push-notification config wire shape.
 * @public
 */
import { z } from 'zod';

/**
 * Authentication info attached to a push-notification config.
 * @public
 */
export const PushNotificationAuthInfoSchema = z.object({
  schemes: z.array(z.string()).min(1),
  credentials: z.string().optional(),
});

/** @public */
export type PushNotificationAuthInfo = z.infer<typeof PushNotificationAuthInfoSchema>;

/**
 * Push-notification configuration set on a task by the caller.
 * @public
 */
export const PushNotificationConfigSchema = z.object({
  url: z.string().min(1),
  token: z.string().optional(),
  authentication: PushNotificationAuthInfoSchema.optional(),
  id: z.string().optional(),
});

/** @public */
export type PushNotificationConfig = z.infer<typeof PushNotificationConfigSchema>;
