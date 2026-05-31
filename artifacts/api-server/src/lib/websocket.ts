import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage } from "http";
import { Server } from "http";
import { logger } from "./logger";

// WebSocket clients: plugin and web browsers
let pluginSocket: WebSocket | null = null;
const webClients = new Set<WebSocket>();

export function setupWebSockets(server: Server) {
  // Plugin WS — Minecraft plugin connects here to stream console
  const pluginWss = new WebSocketServer({ noServer: true });
  // Web clients WS — browser connects here for live console
  const consoleWss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket, head) => {
    const url = req.url ?? "";

    if (url.startsWith("/plugin-ws")) {
      pluginWss.handleUpgrade(req, socket, head, (ws) => {
        pluginWss.emit("connection", ws, req);
      });
    } else if (url.startsWith("/console-ws")) {
      consoleWss.handleUpgrade(req, socket, head, (ws) => {
        consoleWss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  pluginWss.on("connection", (ws: WebSocket) => {
    logger.info("Minecraft plugin connected");
    pluginSocket = ws;

    // Notify all web clients that the plugin is connected
    broadcastToWeb({ type: "status", connected: true });

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        // Forward console log lines to all web clients
        if (msg.type === "log") {
          broadcastToWeb({ type: "log", line: msg.line });
        }
      } catch {
        // Forward raw line as a log
        broadcastToWeb({ type: "log", line: raw.toString() });
      }
    });

    ws.on("close", () => {
      logger.info("Minecraft plugin disconnected");
      pluginSocket = null;
      broadcastToWeb({ type: "status", connected: false });
    });

    ws.on("error", (err) => {
      logger.error({ err }, "Plugin WS error");
    });
  });

  consoleWss.on("connection", (ws: WebSocket) => {
    webClients.add(ws);
    logger.info({ count: webClients.size }, "Web client connected");

    // Send current plugin connection status immediately
    ws.send(JSON.stringify({ type: "status", connected: pluginSocket !== null && pluginSocket.readyState === WebSocket.OPEN }));

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        // Forward commands from web to the plugin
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
  logger.warn({ command }, "Plugin not connected, command not sent");
  return false;
}
