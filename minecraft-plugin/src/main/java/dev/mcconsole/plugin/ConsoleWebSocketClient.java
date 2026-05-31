package dev.mcconsole.plugin;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.logging.Logger;

/**
 * Manages the persistent WebSocket connection to the web backend.
 *
 * Protocol (outgoing):
 *   { "type": "log",     "line": "..." }
 *   { "type": "players", "players": ["name", ...] }
 *   { "type": "ping" }
 *
 * Protocol (incoming):
 *   { "type": "command", "command": "say hello" }
 */
public class ConsoleWebSocketClient {

    public interface ConnectCallback {
        void onPluginConnected();
    }

    private final MCConsolePlugin plugin;
    private final String backendUrl;
    private final int reconnectDelaySecs;
    private final boolean debug;
    private final Logger logger;

    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor();
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicBoolean connected = new AtomicBoolean(false);
    private volatile MinimalWebSocket socket;
    private ScheduledFuture<?> reconnectFuture;
    private ConnectCallback connectCallback;

    public ConsoleWebSocketClient(MCConsolePlugin plugin, String backendUrl,
                                  int reconnectDelaySecs, boolean debug) {
        this.plugin = plugin;
        this.backendUrl = backendUrl;
        this.reconnectDelaySecs = reconnectDelaySecs;
        this.debug = debug;
        this.logger = plugin.getLogger();
    }

    public void setConnectCallback(ConnectCallback callback) {
        this.connectCallback = callback;
    }

    public void connectAsync() {
        running.set(true);
        scheduler.execute(this::connect);
    }

    private void connect() {
        if (!running.get()) return;
        try {
            if (debug) logger.info("[MCConsole] Connecting to " + backendUrl);
            URI uri = new URI(backendUrl);
            socket = new MinimalWebSocket(uri, this);
            socket.connect();
        } catch (URISyntaxException e) {
            logger.severe("[MCConsole] Invalid backend URL: " + backendUrl);
        } catch (Exception e) {
            logger.warning("[MCConsole] Connection failed: " + e.getMessage());
            scheduleReconnect();
        }
    }

    void onOpen() {
        connected.set(true);
        logger.info("[MCConsole] Connected to backend dashboard.");

        // Notify plugin so it can send initial player list
        if (connectCallback != null) {
            try {
                connectCallback.onPluginConnected();
            } catch (Exception ignored) {}
        }

        // Heartbeat every 30s
        scheduler.scheduleAtFixedRate(this::sendPing, 30, 30, TimeUnit.SECONDS);
    }

    void onMessage(String message) {
        if (debug) logger.info("[MCConsole] Received: " + message);
        try {
            if (message.contains("\"type\":\"command\"") || message.contains("\"type\": \"command\"")) {
                String cmd = extractJsonString(message, "command");
                if (cmd != null && !cmd.isEmpty()) {
                    logger.info("[MCConsole] Executing command from dashboard: " + cmd);
                    final String finalCmd = cmd;
                    plugin.getServer().getScheduler().runTask(plugin,
                            () -> plugin.getServer().dispatchCommand(
                                    plugin.getServer().getConsoleSender(), finalCmd));
                }
            }
        } catch (Exception e) {
            logger.warning("[MCConsole] Error processing message: " + e.getMessage());
        }
    }

    void onClose(String reason) {
        connected.set(false);
        logger.warning("[MCConsole] Disconnected from backend: " + reason);
        scheduleReconnect();
    }

    void onError(Exception e) {
        connected.set(false);
        logger.warning("[MCConsole] WebSocket error: " + e.getMessage());
        scheduleReconnect();
    }

    public void sendLog(String line) {
        if (!connected.get() || socket == null) return;
        try {
            String escaped = line
                    .replace("\\", "\\\\")
                    .replace("\"", "\\\"")
                    .replace("\n", "\\n")
                    .replace("\r", "\\r")
                    .replace("\t", "\\t");
            socket.send("{\"type\":\"log\",\"line\":\"" + escaped + "\"}");
        } catch (Exception e) {
            if (debug) logger.warning("[MCConsole] Failed to send log: " + e.getMessage());
        }
    }

    public void sendPlayers(List<String> playerNames) {
        if (!connected.get() || socket == null) return;
        try {
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < playerNames.size(); i++) {
                if (i > 0) sb.append(",");
                sb.append("\"")
                  .append(playerNames.get(i).replace("\\", "\\\\").replace("\"", "\\\""))
                  .append("\"");
            }
            sb.append("]");
            socket.send("{\"type\":\"players\",\"players\":" + sb + "}");
        } catch (Exception e) {
            if (debug) logger.warning("[MCConsole] Failed to send players: " + e.getMessage());
        }
    }

    private void sendPing() {
        if (socket != null && connected.get()) {
            try {
                socket.send("{\"type\":\"ping\"}");
            } catch (Exception ignored) {}
        }
    }

    private void scheduleReconnect() {
        if (!running.get()) return;
        logger.info("[MCConsole] Reconnecting in " + reconnectDelaySecs + "s...");
        if (reconnectFuture != null && !reconnectFuture.isDone()) {
            reconnectFuture.cancel(false);
        }
        reconnectFuture = scheduler.schedule(this::connect, reconnectDelaySecs, TimeUnit.SECONDS);
    }

    public boolean isConnected() {
        return connected.get();
    }

    public void shutdown() {
        running.set(false);
        connected.set(false);
        scheduler.shutdownNow();
        if (socket != null) {
            socket.close();
        }
    }

    private String extractJsonString(String json, String key) {
        String search = "\"" + key + "\"";
        int idx = json.indexOf(search);
        if (idx < 0) return null;
        int colon = json.indexOf(':', idx + search.length());
        if (colon < 0) return null;
        int start = colon + 1;
        while (start < json.length() && json.charAt(start) != '"') start++;
        if (start >= json.length()) return null;
        start++;
        StringBuilder sb = new StringBuilder();
        boolean escaped = false;
        for (int i = start; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaped) {
                if (c == '"') sb.append('"');
                else if (c == '\\') sb.append('\\');
                else if (c == 'n') sb.append('\n');
                else if (c == 't') sb.append('\t');
                else sb.append(c);
                escaped = false;
            } else if (c == '\\') {
                escaped = true;
            } else if (c == '"') {
                break;
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
