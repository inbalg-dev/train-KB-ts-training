/**
 * Branded scalar identifiers — type-safe wrappers around `string`.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §11.4 ("branded
 * scalars: TenantId, TaskId, ArtifactId, …"). Branded types prevent passing
 * a `TenantId` where a `TaskId` is expected, even though both are runtime
 * strings. The brand is a phantom property that exists only at type-check
 * time.
 */

declare const __brand: unique symbol;

/**
 * Generic branding helper. Use `Branded&lt;string, 'TaskId'&gt;` to mint a new
 * scalar identifier with no runtime overhead.
 * @public
 */
export type Branded<TBase, TBrand extends string> = TBase & {
  readonly [__brand]: TBrand;
};

/**
 * Tenant identifier (multi-tenant scoping key).
 * @public
 */
export type TenantId = Branded<string, 'TenantId'>;

/**
 * Task identifier (durable, addressable task).
 * @public
 */
export type TaskId = Branded<string, 'TaskId'>;

/**
 * Artifact identifier (a stored deliverable).
 * @public
 */
export type ArtifactId = Branded<string, 'ArtifactId'>;

/**
 * Run identifier (a single execution attempt of a task).
 * @public
 */
export type RunId = Branded<string, 'RunId'>;

/**
 * Tool identifier (a registered capability the agent can invoke).
 * @public
 */
export type ToolId = Branded<string, 'ToolId'>;

/**
 * Principal (user/agent/service) identifier.
 * @public
 */
export type PrincipalId = Branded<string, 'PrincipalId'>;
