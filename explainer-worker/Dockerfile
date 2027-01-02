FROM node:22-bookworm-slim AS bundle
WORKDIR /src
COPY package*.json ./
RUN npm ci
COPY src/components/explainer ./src/components/explainer
COPY supabase/functions/_shared/narrationPerformance.ts ./supabase/functions/_shared/narrationPerformance.ts
COPY supabase/functions/_shared/whiteboardCues.ts supabase/functions/_shared/explainerPlan.ts supabase/functions/_shared/hookIntelligence.ts supabase/functions/_shared/explainerWritingStyle.ts ./supabase/functions/_shared/
RUN ./node_modules/.bin/esbuild src/components/explainer/renderFilm.ts --bundle --loader:.webp=dataurl --loader:.woff2=dataurl --global-name=Studio --outfile=/bundle.js
FROM mcr.microsoft.com/playwright:v1.56.1-noble
WORKDIR /worker
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core && rm -rf /var/lib/apt/lists/* && npm install playwright@1.56.1 @supabase/supabase-js@2
COPY --from=bundle /bundle.js .
COPY supabase/functions/_shared/narrationPerformance.ts supabase/functions/_shared/whiteboardCues.ts supabase/functions/_shared/explainerDraft.ts supabase/functions/_shared/explainerPlan.ts supabase/functions/_shared/explainerPictures.mjs supabase/functions/_shared/hookIntelligence.ts supabase/functions/_shared/explainerWritingStyle.ts supabase/functions/_shared/hookPlanning.ts /supabase/functions/_shared/
COPY src/components/explainer/whiteboardStyles.mjs src/components/explainer/whiteboardLettering.mjs src/components/explainer/whiteboardTransitions.mjs src/components/explainer/whiteboardTiming.mjs /src/components/explainer/
COPY src/components/explainer/dataPresentation.mjs /src/components/explainer/dataPresentation.mjs
COPY src/components/explainer/formatArt.mjs /src/components/explainer/formatArt.mjs
COPY explainer-worker/hookIntelligence.ts explainer-worker/hookCheck.mjs explainer-worker/joinedHookCheck.mjs ./
COPY explainer-worker/watermark.mjs explainer-worker/music.mjs explainer-worker/worker.mjs explainer-worker/sceneAssets.mjs explainer-worker/narrationPassages.mjs explainer-worker/planContext.mjs explainer-worker/exportQuality.mjs explainer-worker/whiteboardExport.mjs explainer-worker/renderRetry.mjs explainer-worker/durableSave.mjs ./
COPY src/components/explainer/sceneEditing.mjs /src/components/explainer/sceneEditing.mjs
CMD ["node","worker.mjs"]
