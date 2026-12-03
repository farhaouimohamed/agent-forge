import { openDatabase } from "./db/client.js";
import { buildServer } from "./server.js";

const port = Number(process.env.PORT ?? 4000);
// Sans DATABASE_URL, on utilise PGlite stocké localement : aucun serveur PostgreSQL requis en dev.
const database = await openDatabase(process.env.DATABASE_URL ?? "./.data/pglite");
const app = await buildServer({ database, logger: true });

try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
