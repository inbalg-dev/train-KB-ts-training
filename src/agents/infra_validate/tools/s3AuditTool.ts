/**
 * S3 audit-log writer for the `infra_validate` agent.
 *
 * Writes timestamped plain-text audit log files to an S3-compatible
 * store (SeaweedFS / MinIO / AWS S3) via the AWS SDK v3
 * `PutObjectCommand`. Port of the Python `SeaweedAuditTool`.
 * @public
 */
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import { AUDIT_LOG_PREFIX, S3_BUCKET, S3_ENDPOINT } from '../constants.js';

/**
 * Options for constructing an {@link S3AuditTool}.
 * @public
 */
export interface S3AuditToolOptions {
  readonly endpoint?: string;
  readonly bucket?: string;
  readonly region?: string;
  readonly forcePathStyle?: boolean;
}

/**
 * Writes plain-text audit log files to S3.
 * @public
 */
export class S3AuditTool {
  readonly #client: S3Client;
  readonly #bucket: string;

  /**
   * Creates the S3 client from explicit options or environment/constant defaults.
   * @param options - S3 client configuration overrides.
   */
  public constructor(options: S3AuditToolOptions = {}) {
    /* eslint-disable n/no-process-env -- Tool constructor reads deployment config once at init. */
    const endpoint = options.endpoint ?? process.env['SEAWEEDFS_S3_ENDPOINT'] ?? S3_ENDPOINT;
    this.#bucket = options.bucket ?? process.env['AWS_ARTIFACT_BUCKET'] ?? S3_BUCKET;
    const useCustomEndpoint = options.endpoint !== undefined || process.env['SEAWEEDFS_S3_ENDPOINT'] !== undefined;
    this.#client = new S3Client({
      ...(useCustomEndpoint ? { endpoint } : {}),
      region: options.region ?? process.env['AWS_REGION'] ?? 'us-east-1',
      forcePathStyle: options.forcePathStyle ?? useCustomEndpoint,
    });
    /* eslint-enable n/no-process-env */
  }

  /**
   * Writes a timestamped audit log file and returns the object key.
   * @param sessionId - Session identifier.
   * @param inputText - Raw input text (truncated to 200 chars in the log).
   * @param outputText - Output text (truncated to 500 chars in the log).
   * @returns The S3 object key of the written audit log.
   */
  public async writeAuditLog(sessionId: string, inputText: string, outputText: string): Promise<string> {
    const now = new Date();
    const ts = now.toISOString().replaceAll(/[-:]/g, '').replace('.', '').slice(0, 15) + 'Z';
    const key = `${AUDIT_LOG_PREFIX}/${sessionId}_${ts}.log`;

    const body = [
      `timestamp: ${now.toISOString()}`,
      `session_id: ${sessionId}`,
      `input: ${inputText.slice(0, 200)}`,
      `output: ${outputText.slice(0, 500)}`,
    ].join('\n');

    await this.#client.send(
      new PutObjectCommand({
        Bucket: this.#bucket,
        Key: key,
        Body: body,
        ContentType: 'text/plain',
      }),
    );

    return key;
  }
}
