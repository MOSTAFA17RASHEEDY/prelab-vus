// Local development server. Vercel imports src/app.ts directly instead.
import { app } from "./app.js";

const port = Number(process.env.PORT ?? 4310);
app.listen(port, () => {
  console.log(`Foresay API on http://localhost:${port} (BYOK: send X-Gemini-Api-Key; no server key)`);
});
