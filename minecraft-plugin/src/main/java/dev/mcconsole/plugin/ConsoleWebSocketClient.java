package dev.mcconsole.plugin;

import org.bukkit.Bukkit;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.logging.Logger;

import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import java.io.BufferedReader;
import java.io.InputStreamReader;

/**
 * Lightweight WebSocket client using Java's built-in HTTP upgrade mechanism.
 * No external library needed — pure Java 8 compatible.
 *
 * Protocol:
 *   - Outgoing to backend: JSON { "type": "log", "line": "..." }
 *   - Incoming from backend: JSON { "type": "command", "command": "..." }
 *   - Heartbeat ping: JSON { "type": "ping" }
 */
public class ConsoleWebSocketClient {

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

    public ConsoleWebSocketClient(MCConsolePlugin plugin, String backendUrl,
                                  int reconnectDelaySecs, boolean debug) {
        this.plugin = plugin;
        this.backendUrl = backendUrl;
        this.reconnectDelaySecs = reconnectDelaySecs;
        this.debug = debug;
        this.logger = plugin.getLogger();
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
        // Start heartbeat every 30s
        scheduler.scheduleAtFixedRate(this::sendPing, 30, 30, TimeUnit.SECONDS);
    }

    void onMessage(String message) {
        if (debug) logger.info("[MCConsole] Received: " + message);
        try {
            // Simple JSON parsing without external library
            if (message.contains("\"type\":\"command\"") || message.contains("\"type\": \"command\"")) {
                String cmd = extractJsonString(message, "command");
                if (cmd != null && !cmd.isEmpty()) {
                    logger.info("[MCConsole] Executing command from dashboard: " + cmd);
                    final String finalCmd = cmd;
                    // Run on main thread
                    Bukkit.getScheduler().runTask(plugin, () ->
                            Bukkit.dispatchCommand(Bukkit.getConsoleSender(), finalCmd));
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
            String escaped = line.replace("\\", "\\\\").replace("\"", "\\\"")
                    .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t");
            socket.send("{\"type\":\"log\",\"line\":\"" + escaped + "\"}");
        } catch (Exception e) {
            if (debug) logger.warning("[MCConsole] Failed to send log: " + e.getMessage());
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

    /** Simple JSON string field extractor — no library needed */
    private String extractJsonString(String json, String key) {
        String search = "\"" + key + "\"";
        int idx = json.indexOf(search);
        if (idx < 0) return null;
        int colon = json.indexOf(':', idx + search.length());
        if (colon < 0) return null;
        // Skip whitespace and find opening quote
        int start = colon + 1;
        while (start < json.length() && json.charAt(start) != '"') start++;
        if (start >= json.length()) return null;
        start++; // skip opening quote
        StringBuilder sb = new StringBuilder();
        boolean escaped2 = false;
        for (int i = start; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaped2) {
                if (c == '"') sb.append('"');
                else if (c == '\\') sb.append('\\');
                else if (c == 'n') sb.append('\n');
                else if (c == 't') sb.append('\t');
                else sb.append(c);
                escaped2 = false;
            } else if (c == '\\') {
                escaped2 = true;
            } else if (c == '"') {
                break;
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
