import { createServer } from "node:http";
import sirv from "sirv";
import { lanAddresses, rooms } from "./rooms.mjs";

const server = createServer(sirv("dist"));
rooms(server);
const host = process.env.HOST || "0.0.0.0";
server.listen(Number(process.env.PORT || 4173), host, () => {
  const { port } = server.address();
  const addresses = host === "0.0.0.0" ? ["localhost", ...lanAddresses()] : [host];
  console.log("SYNFALL is ready. Open a link in your browser.");
  for (const address of addresses) console.log(`  http://${address}:${port}/`);
  console.log("Keep this window open while you play. Press Ctrl+C to stop.");
});
