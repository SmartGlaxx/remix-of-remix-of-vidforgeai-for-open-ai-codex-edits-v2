# PR #91 single-frame artwork deployment verification

## Source

- Requested minimum: `16b7008` or newer.
- Checked-out source: `16b7008ec89ca44df1e160b3bd0fa97a0601a153` (`main`, merge of PR #91).
- All deployed `supabase/functions` content matched that commit. The only later workspace change adds explicit regression coverage for the requested mocked cases.

## Mocked verification without paid generation

`bunx vitest run src/test/openaiImageModels.test.ts src/test/shotBoard.test.ts --maxWorkers=2`

- 12 tests passed across 2 files.
- Explicit mocked 2×2 grid: image reviewer returned `GRID`; `generateAndStore` returned HTTP-equivalent status 422 and the storage upload spy was never called.
- Explicit mocked single full-frame image: reviewer returned `SINGLE`; generation succeeded and the storage upload spy was called once.
- Existing grid, unclear-layout, reference-edit, private character-input and single-frame cases also passed.
- Provider responses and storage were mocked. No paid image, speech, planning, animation or stitching request was made.

## Deployed functions

Deployment source commit: `16b7008ec89ca44df1e160b3bd0fa97a0601a153`.

| Function | Submitted source SHA-256 |
| --- | --- |
| generate-visual | `2edf66cd8a2cc7b0506341df0f3080156a2617433866ae6f6f8aa363fca18eac` |
| character-film | `68ccd244339361aff6831241c70b5eaf61cf4230415ea116574d3374aa833606` |
| character-film-worker | `71cfc91aefbd303802b430fcb3ba34086cbcf1c64f8b906137048654c59608ce` |
| generate-script | `a51246fec7b38910bf9a605ce36fa2eafb5c2426a66ddd9a4682d97ca06c9a54` |
| plan-storyboard | `3bb945c1b97dbd4e381d7ffb3cee0c62061d88f20006e7c9e232d609e7fa3cc0` |

The deployment tool reported success for all five functions. These hashes identify the submitted source bundles; the available tools do not provide independent remote source readback or numeric deployment versions.

## Preservation boundaries

- No database migration, database write, storage write, job retry or worker warm-up was performed.
- Existing images, drafts, clips and jobs were not modified.
- No frontend publication or infrastructure configuration change was requested or performed.
