import { createApp } from './app.js';
import { localDevGroups, localDevUser } from './auth.js';
import { depsFromEnv } from './config.js';
import { MemoryEarlyStore } from './early/memory.js';
import { earlySettingsFromEnv } from './early/queue.js';

const port = Number(process.env.PORT ?? 3001);
const deps = depsFromEnv();

// Without AWS, the admin page works against an empty in-memory pipeline (nothing transcribes).
const admin = deps.admin ?? {
  early: new MemoryEarlyStore(),
  queue: async (numbers: string[]) => console.log(`Would queue episodes ${numbers.join(', ')}`),
  ...earlySettingsFromEnv(),
};

createApp({ ...deps, admin, resolveUser: localDevUser, resolveGroups: localDevGroups }).listen(
  port,
  () => {
    console.log(`API listening on http://localhost:${port} (signed in as the local dev fan)`);
  },
);
