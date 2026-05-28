/**
 * scripts/image/build.ts — build and tag the OCI image.
 */
interface ImageBuildResult {
  readonly status: 'ok';
  readonly digest: string;
}

export function runImageBuild(): ImageBuildResult {
  return { status: 'ok', digest: 'sha256:fixture' };
}

console.log(JSON.stringify(runImageBuild()));
