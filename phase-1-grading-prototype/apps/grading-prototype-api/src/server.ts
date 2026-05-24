import { config } from "./config.js";
import { createApp } from "./app.js";
import { ensureStore } from "./local-store.js";

await ensureStore();

createApp().listen(config.port, () => {
  console.log(`Bujhchi grading prototype API listening on http://localhost:${config.port}`);
});
