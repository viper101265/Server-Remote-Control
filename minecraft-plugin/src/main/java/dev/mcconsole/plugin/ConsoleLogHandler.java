package dev.mcconsole.plugin;

import java.util.logging.Handler;
import java.util.logging.LogRecord;

/**
 * Attaches to the root Java logger and forwards every log line
 * to the WebSocket backend.
 */
class ConsoleLogHandler extends Handler {

    private final ConsoleWebSocketClient wsClient;

    ConsoleLogHandler(ConsoleWebSocketClient wsClient) {
        this.wsClient = wsClient;
    }

    @Override
    public void publish(LogRecord record) {
        if (record == null || record.getMessage() == null) return;
        try {
            String level = record.getLevel().getName();
            String msg = record.getMessage();

            // Format thrown exceptions if present
            Throwable thrown = record.getThrown();
            if (thrown != null) {
                msg += " | " + thrown.getClass().getSimpleName() + ": " + thrown.getMessage();
            }

            String line = "[" + level + "] " + msg;
            wsClient.sendLog(line);
        } catch (Exception ignored) {
            // Never throw from a log handler
        }
    }

    @Override
    public void flush() {}

    @Override
    public void close() {}
}
