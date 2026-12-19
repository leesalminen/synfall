import { rooms } from "./rooms.mjs";
export default {
  plugins: [
    {
      name: "synfall",
      configureServer(server) {
        rooms(server.httpServer);
      },
      configurePreviewServer(server) {
        rooms(server.httpServer);
      },
    },
  ],
};
