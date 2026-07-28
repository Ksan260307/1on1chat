/**
 * deno_server.ts — Deno Deploy entry point.
 *
 * Handles the WebSocket matchmaking/relay (reusing the same pure `Matchmaker`
 * and `createDispatcher` as the Node server) and also statically serves the
 * frontend in ../docs, so opening the *.deno.dev URL directly works too.
 *
 * Local:   deno task start
 * Deploy:  point Deno Deploy at this file (server/deno_server.ts).
 */
import { serveDir } from "@std/http/file-server";
import { fromFileUrl } from "@std/path";
import { Matchmaker } from "./matchmaker.js";
import { createDispatcher } from "./relay.js";

const mm = new Matchmaker();
const clients = new Map<string, WebSocket>();

const sendTo = (id: string, obj: unknown) => {
  const ws = clients.get(id);
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
};
const dispatcher = createDispatcher(mm, sendTo);

const DOCS_ROOT = fromFileUrl(new URL("../docs", import.meta.url));

Deno.serve((req: Request) => {
  // --- WebSocket upgrade ---
  if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
    const { socket, response } = Deno.upgradeWebSocket(req);
    const id = crypto.randomUUID();
    socket.onopen = () => {
      clients.set(id, socket);
      sendTo(id, { type: "welcome", id });
    };
    socket.onmessage = (e) => {
      let msg: unknown;
      try { msg = JSON.parse(e.data as string); } catch { return; }
      dispatcher.handle(id, msg as { type: string });
    };
    socket.onclose = () => {
      clients.delete(id);
      dispatcher.close(id);
    };
    socket.onerror = () => { try { socket.close(); } catch { /* ignore */ } };
    return response;
  }

  // --- static frontend (bonus; primary hosting is GitHub Pages) ---
  return serveDir(req, { fsRoot: DOCS_ROOT, showIndex: true, quiet: true });
});
