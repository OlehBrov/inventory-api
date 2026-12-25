import { createApp } from "./app.js";
import { type Config, loadConfig } from "./config.js";
import { createDb } from "./db.js";

function loadConfigOrExit(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const config = loadConfigOrExit();

createApp(createDb(config.databaseUrl), config.jwtSecret).listen(
  config.port,
  (error) => {
    if (error) {
      console.error(`Cannot listen on port ${config.port}: ${error.message}`);
      process.exit(1);
    }
    console.log(`Server is listening on http://localhost:${config.port}`);
  },
);
