import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import ts from "typescript";
import { z } from "zod";
import { canDownloadJoinedFilm, joinedFilmUrl } from "../../supabase/functions/_shared/joinedHookMedia";
import { joinedHookWindows } from "../../explainer-worker/joinedHookCheck.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";
const lease = "33333333-3333-4333-8333-333333333333";
const filmUrl = "https://sample.r2.dev/finished.mp4";
const opening = {
  score: 92, openingNarration: "Look here.", firstFrame: "A tilted compass.", transition: "Show the compass needle.",
  promisedPayoff: "Explain why the needle turns.", payoffAnchor: "magnetic field",
  timedVisualBeats: Array.from({length: 5}, (_, second) => ({second, visual: "The needle moves."})),
};
const words = [
  { word: "Look", start: 0, end: 0.3 }, { word: "here.", start: 0.3, end: 0.6 },
  { word: "magnetic", start: 13, end: 13.3 }, { word: "field", start: 13.3, end: 13.8 },
];

function source(path: string) {
  return ts.transpile(readFileSync(path, "utf8").replace(/^import .*;\n/gm, "").replace(/^export /gm, ""),
    { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
}

function workerBridge() {
  const row: Record<string, unknown> = {
    id, owner_id: owner, stitch_id: "confirmed-stitch", lease, state: "pending", film_url: null, review_started: false, review_batch:0, transcript_started:false,
    created_at: new Date().toISOString(), hook: {selected: opening},
  };
  const grade = vi.fn(async () => {
    expect(row).toMatchObject({film_url: filmUrl, review_started: true, state: "pending"});
    return [];
  });
  const from = vi.fn(() => {
    let patch: object | undefined;
    const filters: [string, unknown][] = [];
    const query = {
      select: () => query,
      update: (value: object) => { patch = value; return query; },
      eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
      maybeSingle: async () => ({ data: filters.every(([key, value]) => row[key] === value)
        ? Object.assign(row, patch ?? {}) : null }),
    };
    return query;
  });
  const db = {from, storage: {from: vi.fn(() => ({}))}};
  const send = vi.fn(async () => Response.json({status: "COMPLETED", output: {final_video_url: filmUrl}}));
  const handle = new Function("STITCH_ENDPOINT", "joinedFilmUrl", "canDownloadJoinedFilm", "gradeHookStills", "AbortSignal",
    source("supabase/functions/explainer-bridge/joinedHook.ts") + "\nreturn joinedHookRequest;"
  )("mock-stitch-endpoint", joinedFilmUrl, canDownloadJoinedFilm, grade, {timeout: () => new AbortController().signal});
  const call = (action: string, extra = {}, token = lease) => handle(db, {id, token, action, ...extra}, () => "mock-key", send);
  return {call, row, send, grade};
}

describe("durable joined film hook check", () => {
  it("publishes the film before vision runs and persists the final report", async () => {
    const {call, row, send, grade} = workerBridge();
    expect(await call("joined_hook_poll")).toEqual([{url: filmUrl}]);
    expect(row).toMatchObject({film_url: filmUrl, review_started: false, state: "pending"});
    expect(grade).not.toHaveBeenCalled();
    expect(send.mock.calls).toHaveLength(1);
    await call("joined_hook_review", { points: [{stillPaths: [`${owner}/${id}/hook-0-0.jpg`]}] });
    expect(grade).toHaveBeenCalledOnce();
    const report = {status: "passed", openingScore: 92, points: [], summary: "Passed."};
    expect(await call("joined_hook_report", {report})).toEqual([{ok: true}]);
    expect(row).toMatchObject({film_url: filmUrl, report: {...report, outputPath: filmUrl}, lease: null, state: "done"});
  });

  it("rejects foreign stills and never repeats a review after a lease handoff", async () => {
    const {call, row, grade} = workerBridge();
    await call("joined_hook_poll");
    expect((await call("joined_hook_upload", {path: `${id}/${owner}/hook-0-0.jpg`}))[1]).toBe(403);
    expect(grade).not.toHaveBeenCalled();
    const points = [{stillPaths: [`${owner}/${id}/hook-0-0.jpg`]}];
    await call("joined_hook_review", {points});
    expect((await call("joined_hook_review", {points}))[1]).toBe(409);
    row.lease = id;
    expect((await call("joined_hook_poll"))[1]).toBe(409);
    expect(await call("joined_hook_poll", {}, id)).toEqual([{ok: true}]);
    expect(row).toMatchObject({state: "unavailable", film_url: filmUrl});
    expect(grade).toHaveBeenCalledOnce();
  });

  it("uses actual stitched windows and links the payoff to the correct clip", () => {
    expect(joinedHookWindows({selected: opening}, words, [2, 2], 21)).toMatchObject([
      {role: "opening", start: 0, end: 5, scene: 0, spoken: "Look here."},
      {role: "bridge", start: 5, end: 15, scene: 0},
      {role: "payoff", start: 11, end: 16.8, scene: 1, spoken: "magnetic field"},
    ]);
    const finalWords = [...words, {word: "magnetic", start: 18, end: 18.8}, {word: "north", start: 19, end: 19.5}];
    expect(joinedHookWindows({selected: {...opening, payoffAnchor: "magnetic north"}}, finalWords, [2, 2, 2], 21).at(-1))
      .toMatchObject({role: "payoff", start: 16, end: 21, scene: 2});
    expect(joinedFilmUrl({output: {url: filmUrl}})).toBe(filmUrl);
    expect(canDownloadJoinedFilm(filmUrl)).toBe(true);
    expect(canDownloadJoinedFilm("https://sample.r2.dev.untrusted.test/film.mp4")).toBe(false);
    expect(canDownloadJoinedFilm("https://user:pass@sample.r2.dev/film.mp4")).toBe(false);
  });
});

function stitchEndpoint(insertError = false) {
  const insert = vi.fn(async () => ({error: insertError ? {code: "test_error"} : null}));
  const filters: Record<string, unknown> = {};
  const query = {
    insert, select: () => query,
    eq: (key: string, value: unknown) => { filters[key] = value; return query; },
    maybeSingle: async () => ({data: filters.owner_id === owner ? {film_url: filmUrl} : null, error: null}),
  };
  const send = vi.fn(async (_url: string, _options: RequestInit) => Response.json({id: "confirmed-stitch"}));
  let serve!: (request: Request) => Promise<Response>;
  const createClient = () => ({
    auth: { getUser: async (token: string) => ({data: {user: {id: token}}}) },
    from: () => query,
  });
  const names = ["createClient", "Deno", "fetch", "z", "corsHeaders", "MAX_PLANNED_CLIPS", "resolveAccountTier",
    "STITCH_ENDPOINT", "stitchEnvelope", "exportResolution", "renderWatermark", "retentionSchema"];
  new Function(...names, source("supabase/functions/studio-stitch/index.ts"))(
    createClient, {env: {get: () => "mock-key"}, serve: (fn: typeof serve) => { serve = fn; }},
    send, z, {}, 2000, () => "free", "mock-stitch-endpoint", (input: unknown) => input, () => "1280x720", () => undefined, z.unknown(),
  );
  const call = (body: object, token = owner) => serve(new Request("https://example.test/studio-stitch", {
    method: "POST", headers: {Authorization: `Bearer ${token}`}, body: JSON.stringify(body),
  }));
  return {call, insert, send, filters};
}

describe("stitch submission and report access", () => {
  const submit = {
    action: "submit", video_clips: [{url: filmUrl, shot_index: 0, words: 2}],
    voiceover_url: "https://sample.r2.dev/narration.mp3", narrated_cuts: true, preserve_clip_audio: false,
    hook_check: {selected: opening, words},
  };

  it("binds the check to the confirmed stitch ID and keeps hook data out of the provider request", async () => {
    const {call, send, insert} = stitchEndpoint();
    const result = await (await call(submit)).json();
    expect(result).toMatchObject({job_id: "confirmed-stitch", hook_check_id: expect.any(String)});
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      id: result.hook_check_id, owner_id: owner, stitch_id: "confirmed-stitch", hook: {selected: opening}, words, clip_words: [2],
    });
    expect(JSON.parse(String(send.mock.calls[0][1].body))).not.toHaveProperty("hook_check");
  });

  it("keeps the confirmed stitch usable when optional check data or storage fails", async () => {
    const {call, send, insert} = stitchEndpoint(true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await (await call(submit)).json()).toEqual({job_id: "confirmed-stitch", status: "IN_QUEUE"});
      expect(await (await call({...submit, hook_check: {bad: true}})).json()).toEqual({job_id: "confirmed-stitch", status: "IN_QUEUE"});
      expect(send).toHaveBeenCalledTimes(2);
      expect(insert).toHaveBeenCalledOnce();
    } finally { warn.mockRestore(); }
  });

  it("scopes check status to the authenticated owner and never queries the provider", async () => {
    const {call, filters, send} = stitchEndpoint();
    expect((await call({action: "hook_status", id}, id)).status).toBe(404);
    expect(filters).toEqual({owner_id: id, id});
    expect(await (await call({action: "hook_status", id})).json()).toEqual({film_url: filmUrl});
    expect(filters).toEqual({owner_id: owner, id});
    expect(send).not.toHaveBeenCalled();
  });
});

it("reviews chapter handoffs and open loops at spoken section boundaries",()=>{
  const aligned = [
    ...words,
    {word:"Policy",start:17,end:17.4},
    {word:"changed.",start:17.4,end:18},
    {word:"The",start:18.4,end:18.6},
    {word:"door",start:18.6,end:19},
    {word:"opened.",start:19,end:19.5},
  ];
  const points = joinedHookWindows({
    selected:opening,chapterAnchors:["policy changed"],retention:{
      bridge:"Continue the first question.",chapterHooks:["Show what the old policy held back."],
      openLoops:[{chapterIndex:1,setup:"A locked door",resolution:"The policy opens it",spokenAnchor:"the door opened"}],
    },
  },aligned,[],25,[10,10,5]);
  expect(points.map(point=>point.role)).toEqual(["opening","bridge","handoff","loop","payoff"]);
  expect(points.find(point=>point.role==="handoff")).toMatchObject({start:15,end:19,scene:1});
  expect(points.find(point=>point.role==="loop")).toMatchObject({start:16.4,end:21.5,scene:1});
});

it("keeps critique batches sequential and rejects replaying any accepted batch", async () => {
  const {call,row,grade} = workerBridge();
  await call("joined_hook_poll");
  const points = [{stillPaths:[`${owner}/${id}/hook-4-0.jpg`]}];
  expect((await call("joined_hook_review",{batch:1,points}))[1]).toBe(409);
  expect((await call("joined_hook_review",{batch:0,points}))[1]).toBeUndefined();
  expect((await call("joined_hook_review",{batch:0,points}))[1]).toBe(409);
  expect((await call("joined_hook_review",{batch:1,points}))[1]).toBeUndefined();
  expect(row.review_batch).toBe(2);
  expect(grade).toHaveBeenCalledTimes(2);
});
