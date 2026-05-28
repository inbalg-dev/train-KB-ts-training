/**
 * A2A v0.3.x AgentCard wire shape.
 *
 * Served at `/.well-known/agent.json`. Describes the agent's identity,
 * declared skills, supported transports, capability flags, and the
 * extension URIs the agent honours (HITL, HOTL observability, guardrail
 * events).
 * @public
 */
import { z } from 'zod';

/**
 * AgentCard skill descriptor.
 * @public
 */
export const AgentCardSkillSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  tags: z.array(z.string()).optional(),
  examples: z.array(z.string()).optional(),
  inputModes: z.array(z.string()).optional(),
  outputModes: z.array(z.string()).optional(),
});

/** @public */
export type AgentCardSkill = z.infer<typeof AgentCardSkillSchema>;

/**
 * AgentCard extension descriptor.
 * @public
 */
export const AgentCardExtensionSchema = z.object({
  id: z.string().min(1),
  uri: z.string().min(1),
  description: z.string().optional(),
  required: z.boolean().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

/** @public */
export type AgentCardExtension = z.infer<typeof AgentCardExtensionSchema>;

/**
 * AgentCard capabilities descriptor.
 * @public
 */
export const AgentCardCapabilitiesSchema = z.object({
  streaming: z.boolean().optional(),
  pushNotifications: z.boolean().optional(),
  stateTransitionHistory: z.boolean().optional(),
  extensions: z.array(AgentCardExtensionSchema).optional(),
});

/** @public */
export type AgentCardCapabilities = z.infer<typeof AgentCardCapabilitiesSchema>;

/**
 * AgentCard provider descriptor.
 * @public
 */
export const AgentCardProviderSchema = z.object({
  organization: z.string().min(1),
  url: z.string().min(1),
});

/** @public */
export type AgentCardProvider = z.infer<typeof AgentCardProviderSchema>;

/**
 * AgentCard root shape.
 * @public
 */
export const AgentCardSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  url: z.string().min(1),
  version: z.string().min(1),
  protocolVersion: z.string().min(1).optional(),
  preferredTransport: z.string().optional(),
  defaultInputModes: z.array(z.string()).optional(),
  defaultOutputModes: z.array(z.string()).optional(),
  provider: AgentCardProviderSchema.optional(),
  capabilities: AgentCardCapabilitiesSchema,
  skills: z.array(AgentCardSkillSchema),
  supportsAuthenticatedExtendedCard: z.boolean().optional(),
  documentationUrl: z.string().optional(),
  iconUrl: z.string().optional(),
});

/** @public */
export type AgentCard = z.infer<typeof AgentCardSchema>;
