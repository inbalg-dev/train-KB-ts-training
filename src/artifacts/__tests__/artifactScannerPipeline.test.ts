import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { ArtifactScannerPipeline, InMemoryAuditBucketAdapter, LocalObjectArtifactAdapter } from '../index.js';

const knownBadContent = Buffer.from('bad');
const sha256 = (input: Buffer): string => createHash('sha256').update(input).digest('hex');

describe('P2-03 ArtifactScannerPipeline', () => {
  it('rejects oversized, forbidden-mime, and known-bad inputs', async () => {
    const pipeline = new ArtifactScannerPipeline({
      allowedMimeTypes: ['text/plain'],
      knownBadSha256: [sha256(knownBadContent)],
      maxSizeBytes: 4,
    });

    await expect(
      pipeline.scan({
        content: Buffer.from('too large'),
        contentType: 'text/plain',
        filename: 'large.txt',
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({ reason: 'size_exceeded', status: 'fail' });

    await expect(
      pipeline.scan({
        content: Buffer.from('ok'),
        contentType: 'application/x-msdownload',
        filename: 'bad.exe',
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({ reason: 'mime_forbidden', status: 'fail' });

    await expect(
      pipeline.scan({
        content: knownBadContent,
        contentType: 'text/plain',
        filename: 'known-bad.txt',
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({ reason: 'hash_known_bad', status: 'fail' });
  });

  it('stores passing artifacts and mirrors scan evidence to the audit bucket', async () => {
    const audit = new InMemoryAuditBucketAdapter();
    const pipeline = new ArtifactScannerPipeline({
      allowedMimeTypes: ['text/plain'],
      audit,
      knownBadSha256: [],
      maxSizeBytes: 128,
    });

    const result = await pipeline.scan({
      content: Buffer.from('safe'),
      contentType: 'text/plain',
      filename: 'safe.txt',
      tenantId: 'tenant-a',
    });

    expect(result).toMatchObject({ sha256: sha256(Buffer.from('safe')), status: 'pass' });
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0]).toMatchObject({ status: 'pass', tenantId: 'tenant-a' });
  });

  it('exposes the WORM local object adapter from the artifact layer', () => {
    expect(LocalObjectArtifactAdapter).toBeDefined();
  });

  it('rejects EICAR, archive-bomb, and YARA-rule fixtures', async () => {
    const pipeline = new ArtifactScannerPipeline({
      allowedMimeTypes: ['application/zip', 'text/plain'],
      knownBadSha256: [],
      maxSizeBytes: 1024,
    });

    await expect(
      pipeline.scan({
        content: Buffer.from(String.raw`X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`),
        contentType: 'text/plain',
        filename: 'eicar.txt',
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({ reason: 'clamav_eicar', status: 'fail' });
    await expect(
      pipeline.scan({
        content: Buffer.concat([Buffer.from([80, 75, 3, 4]), Buffer.from('ZIP_BOMB_UNCOMPRESSED_BYTES=999999999')]),
        contentType: 'application/zip',
        filename: 'bomb.zip',
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({ reason: 'archive_bomb', status: 'fail' });
    await expect(
      pipeline.scan({
        content: Buffer.from([0xde, 0xad, 0xbe, 0xef, ...Buffer.from('VA_OP_YARA_FORBIDDEN')]),
        contentType: 'text/plain',
        filename: 'match.bin',
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({ reason: 'yara_match', status: 'fail' });
  });
});
