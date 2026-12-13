// Shared edge files import zod with Deno's npm: specifier; tests alias it to the app's zod.
declare module "npm:zod@3" { export * from "zod"; }
declare module "npm:zod@3.25.76" { export * from "zod"; }
