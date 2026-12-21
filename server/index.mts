import { createServer } from "node:http";
import next from "next";
import { createApp } from "./app";
import { config } from "./config";

const dev = process.env.NODE_ENV !== "production";
const app = createApp();
const site = next({ dev, hostname: config.host, port: config.port });
await site.prepare();
const page = site.getRequestHandler();
const upgrade = site.getUpgradeHandler();

const server = createServer(async (req, res) => {
  if (!(await app.handle(req, res))) await page(req, res);
});
server.on("upgrade", (req, socket, head) => {
  if (!app.upgrade(req, socket, head)) void upgrade(req, socket, head);
});
server.listen(config.port, config.host, () => console.log(`I miss you Mom is listening on ${config.host}:${config.port}`));

const stop = () => {
  server.close();
  app.close();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
