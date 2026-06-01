import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage } from "http";
import { Server } from "http";
import { logger } from "./logger";
import { sessionParser } from "./session";

// Current state
let pluginSocket: WebSocket | null = null;
const webClients = new Set<WebSocket>();
let currentPlayers: string[] = [];
const pendingCommands: string[] = [];

export function setupWebSockets(server: Server) {
  const pluginWss = new WebSocketServer({ noServer: true });
  const consoleWss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket, head) => {
    const url = req.url ?? "";

    if (url.startsWith("/plugin-ws")) {
      // Plugin connection — no browser auth needed
      pluginWss.handleUpgrade(req, socket, head, (ws) => {
        pluginWss.emit("connection", ws, req);
      });
    } else if (url.startsWith("/console-ws")) {
      // Browser connection — require session auth
      sessionParser(req as any, {} as any, () => {
        const session = (req as any).session;
        if (!session?.authenticated) {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }
        consoleWss.handleUpgrade(req, socket, head, (ws) => {
          consoleWss.emit("connection", ws, req);
        });
      });
    } else {
      socket.destroy();
    }
  });

  pluginWss.on("connection", (ws: WebSocket) => {
    logger.info("Minecraft plugin connected");
    pluginSocket = ws;

    broadcastToWeb({ type: "status", connected: true });

    // Drain any commands that were queued while the plugin was offline
    if (pendingCommands.length > 0) {
      const queued = pendingCommands.splice(0);
      logger.info({ count: queued.length }, "Flushing queued commands to plugin");
      broadcastToWeb({
        type: "log",
        line: `[ ${queued.length} queued command${queued.length === 1 ? "" : "s"} will now run ]`,
      });
      for (const cmd of queued) {
        ws.send(JSON.stringify({ type: "command", command: cmd }));
        broadcastToWeb({ type: "log", line: `[queued] > ${cmd}` });
        logger.info({ command: cmd }, "Queued command sent to plugin");
      }
    }

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === "log") {
          broadcastToWeb({ type: "log", line: msg.line });
        } else if (msg.type === "players") {
          currentPlayers = Array.isArray(msg.players) ? msg.players : [];
          broadcastToWeb({ type: "players", players: currentPlayers });
        }
        // ignore ping type
      } catch {
        // Forward raw line as a log
        broadcastToWeb({ type: "log", line: raw.toString() });
      }
    });

    ws.on("close", () => {
      logger.info("Minecraft plugin disconnected");
      pluginSocket = null;
      currentPlayers = [];
      broadcastToWeb({ type: "status", connected: false });
      broadcastToWeb({ type: "players", players: [] });
    });

    ws.on("error", (err) => {
      logger.error({ err }, "Plugin WS error");
    });
  });

  consoleWss.on("connection", (ws: WebSocket) => {
    webClients.add(ws);
    logger.info({ count: webClients.size }, "Web client connected");

    // Send current state immediately on connect
    ws.send(JSON.stringify({
      type: "status",
      connected: pluginSocket !== null && pluginSocket.readyState === WebSocket.OPEN,
    }));
    ws.send(JSON.stringify({ type: "players", players: currentPlayers }));
    ws.send(JSON.stringify({ type: "queue", pending: pendingCommands.length }));

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "command" && typeof msg.command === "string") {
          sendCommandToPlugin(msg.command);
        }
      } catch {
        logger.warn("Invalid message from web client");
      }
    });

    ws.on("close", () => {
      webClients.delete(ws);
      logger.info({ count: webClients.size }, "Web client disconnected");
    });

    ws.on("error", (err) => {
      logger.error({ err }, "Web client WS error");
    });
  });
}

export function broadcastToWeb(msg: object) {
  const data = JSON.stringify(msg);
  for (const client of webClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

export function sendCommandToPlugin(command: string) {
  if (pluginSocket && pluginSocket.readyState === WebSocket.OPEN) {
    pluginSocket.send(JSON.stringify({ type: "command", command }));
    logger.info({ command }, "Command sent to plugin");
    return true;
  }
  // Plugin offline — queue it for when the plugin reconnects
  pendingCommands.push(command);
  logger.warn({ command, queueLength: pendingCommands.length }, "Plugin offline, command queued");
  broadcastToWeb({
    type: "log",
    line: `[ Plugin offline — queued: ${command} (${pendingCommands.length} pending) ]`,
  });
  broadcastToWeb({ type: "queue", pending: pendingCommands.length });
  return false;
}
