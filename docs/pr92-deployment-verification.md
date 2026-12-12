# PR #92 storage function deployment

## Source verification

Deployed from main commit `a9f2af0402b925169d60faba37337354484f30d6`, merging PR #92 implementation `8dc7b735c7d68bc8f10fa78ed335db5396e7a97f`.

There was no diff between this commit and the deployed function directories or shared `filmRuntime.ts`.

Both `character-film/index.ts` and `character-film-worker/index.ts` import `_shared/filmRuntime.ts`. Its `isOutputHost` implementation accepts:

- `ipfs.filebase.io` and subdomains ending in `.s3.filebase.com`.
- Subdomains ending in `.r2.dev`, without requiring `STORAGE_PUBLIC_HOST`.
- Existing Replicate hosts, the backend host, and an optional explicitly configured storage host.

The calling frame and assembly-save paths also require HTTPS.

Shared runtime file SHA-256: `ddd81624d7cdcc6b7082c9e568ed3392b092ab5264b0709775b92b51a62ead91`.

## Deployment receipts

The deployment tool successfully deployed both functions and returned these submitted bundle fingerprints (files and settings):

| Function | Source commit | Submitted bundle SHA-256 |
| --- | --- | --- |
| character-film | a9f2af0 | 656037d059d1cd1f15fbff0c051ac10a0770f0d81805e9419d1e9313fff0c54e |
| character-film-worker | a9f2af0 | a07eb66c3731498a5b06d77af2aeb3cebf1b39abe9fbe839042edf8f830a05b3 |

These are submitted-source identities, not numeric live deployment versions. The exposed tool does not return numeric versions or downloaded deployed source; independent remote source readback could not be performed. No marker-only commit is used as proof.

## Offline validation and boundaries

`bunx vitest run src/test/characterNarrationVoice.test.ts --maxWorkers=2`: five tests passed, including actual extracted host-check execution accepting R2 and Filebase, optional custom host behavior, and rejection of deceptive suffixes.

No endpoint allocations, storage credentials, secrets, speech routes, database records, or frontend publishing were changed. No generation, retry, warm-up, stitch, or upload probe was initiated. Muse's external image pinning and R2 upload/readability probes remain separate from this deployment.