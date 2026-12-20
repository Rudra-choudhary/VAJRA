import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
const { port, host } = loadConfig();
const app = await createApp();
app.get("/live", async () => ({ status: "alive" }));
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => void app.close());
await app.listen({ port, host });
