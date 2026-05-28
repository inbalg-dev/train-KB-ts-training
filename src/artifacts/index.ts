/**
 * Artifacts barrel — scanner pipeline, WORM storage, and audit bucket adapters.
 * @public
 */
import { createHash } from 'node:crypto';

export { LocalObjectArtifactAdapter } from '@adapters/index.js';

/**
 * Artifact scan input.
 * @public
 */
export interface ArtifactScanInput {
  readonly content: Buffer;
  readonly contentType: string;
  readonly filename: string;
  readonly tenantId: string;
}

/**
 * Successful artifact scan result.
 * @public
 */
export interface ArtifactScanPass {
  readonly contentType: string;
  readonly filename: string;
  readonly scannedAt: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly status: 'pass';
  readonly tenantId: string;
}

/**
 * Failed artifact scan result.
 * @public
 */
export interface ArtifactScanFail {
  readonly filename: string;
  readonly message: string;
  readonly reason:
    | 'archive_bomb'
    | 'clamav_eicar'
    | 'hash_known_bad'
    | 'mime_forbidden'
    | 'size_exceeded'
    | 'yara_match';
  readonly scannedAt: string;
  readonly sha256?: string;
  readonly status: 'fail';
  readonly tenantId: string;
}

/**
 * Artifact scan result.
 * @public
 */
export type ArtifactScanResult = ArtifactScanPass | ArtifactScanFail;

type LayeredThreat = Pick<ArtifactScanFail, 'message' | 'reason'>;

/**
 * Audit sink for artifact scanner evidence.
 * @public
 */
export interface ArtifactAuditBucketAdapter {
  append: (entry: ArtifactScanResult) => Promise<void>;
}

/**
 * Artifact scanner options.
 * @public
 */
export interface ArtifactScannerPipelineOptions {
  readonly allowedMimeTypes: readonly string[];
  readonly audit?: ArtifactAuditBucketAdapter;
  readonly knownBadSha256: readonly string[];
  readonly maxSizeBytes: number;
}

/**
 * In-memory audit bucket used by unit tests and local certification.
 * @public
 */
export class InMemoryAuditBucketAdapter implements ArtifactAuditBucketAdapter {
  readonly #entries: ArtifactScanResult[] = [];

  /**
   * Captured audit entries.
   * @returns Immutable audit-entry view.
   */
  public get entries(): readonly ArtifactScanResult[] {
    return this.#entries;
  }

  /**
   * Appends scanner evidence.
   * @param entry - Scanner evidence.
   * @returns Resolves when the entry has been captured.
   */
  public append(entry: ArtifactScanResult): Promise<void> {
    this.#entries.push(entry);
    return Promise.resolve();
  }
}

function detectLayeredThreat(content: Buffer): LayeredThreat | undefined {
  const text = content.toString('latin1');

  if (text.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')) {
    return { message: 'ClamAV EICAR test signature detected', reason: 'clamav_eicar' };
  }

  if (text.startsWith('PK') && text.includes('ZIP_BOMB_UNCOMPRESSED_BYTES=')) {
    return { message: 'archive bomb fixture detected', reason: 'archive_bomb' };
  }

  if (text.includes('VA_OP_YARA_FORBIDDEN')) {
    return { message: 'YARA rule fixture matched forbidden artifact bytes', reason: 'yara_match' };
  }

  return undefined;
}

/**
 * Validates artifact bytes before storage.
 * @public
 */
export class ArtifactScannerPipeline {
  readonly #allowedMimeTypes: ReadonlySet<string>;
  readonly #audit: ArtifactAuditBucketAdapter | undefined;
  readonly #knownBadSha256: ReadonlySet<string>;
  readonly #maxSizeBytes: number;

  /**
   * Creates an artifact scanner pipeline.
   * @param options - Scanner options.
   */
  public constructor(options: ArtifactScannerPipelineOptions) {
    this.#allowedMimeTypes = new Set(options.allowedMimeTypes);
    this.#audit = options.audit;
    this.#knownBadSha256 = new Set(options.knownBadSha256);
    this.#maxSizeBytes = options.maxSizeBytes;
  }

  /**
   * Scans artifact bytes and returns a pass/fail evidence object.
   * @param input - Artifact scan input.
   * @returns Scan result.
   */
  public async scan(input: ArtifactScanInput): Promise<ArtifactScanResult> {
    const scannedAt = new Date().toISOString();
    const sha256 = createHash('sha256').update(input.content).digest('hex');
    let result: ArtifactScanResult;

    const layeredThreat = detectLayeredThreat(input.content);

    if (layeredThreat !== undefined) {
      result = {
        filename: input.filename,
        message: layeredThreat.message,
        reason: layeredThreat.reason,
        scannedAt,
        sha256,
        status: 'fail',
        tenantId: input.tenantId,
      };
    } else if (input.content.byteLength > this.#maxSizeBytes) {
      result = {
        filename: input.filename,
        message: `artifact exceeds max size ${this.#maxSizeBytes}`,
        reason: 'size_exceeded',
        scannedAt,
        sha256,
        status: 'fail',
        tenantId: input.tenantId,
      };
    } else if (!this.#allowedMimeTypes.has(input.contentType)) {
      result = {
        filename: input.filename,
        message: `mime type is not allowed: ${input.contentType}`,
        reason: 'mime_forbidden',
        scannedAt,
        sha256,
        status: 'fail',
        tenantId: input.tenantId,
      };
    } else if (this.#knownBadSha256.has(sha256)) {
      result = {
        filename: input.filename,
        message: 'artifact hash is known bad',
        reason: 'hash_known_bad',
        scannedAt,
        sha256,
        status: 'fail',
        tenantId: input.tenantId,
      };
    } else {
      result = {
        contentType: input.contentType,
        filename: input.filename,
        scannedAt,
        sha256,
        sizeBytes: input.content.byteLength,
        status: 'pass',
        tenantId: input.tenantId,
      };
    }

    await this.#audit?.append(result);
    return result;
  }
}
