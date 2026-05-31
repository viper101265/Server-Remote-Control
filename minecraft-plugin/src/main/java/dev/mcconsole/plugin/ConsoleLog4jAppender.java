package dev.mcconsole.plugin;

import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.appender.AbstractAppender;

import java.io.Serializable;

/**
 * Log4j2 appender that forwards ALL Minecraft server console output
 * to the WebSocket backend. Spigot uses Log4j2 (not java.util.logging)
 * for its main console output, so this is the correct capture point.
 */
class ConsoleLog4jAppender extends AbstractAppender {

    private final ConsoleWebSocketClient wsClient;

    ConsoleLog4jAppender(ConsoleWebSocketClient wsClient) {
        super("MCConsoleWebAppender", null, null, true);
        this.wsClient = wsClient;
    }

    @Override
    public void append(LogEvent event) {
        if (event == null) return;
        try {
            String msg = event.getMessage().getFormattedMessage();
            if (msg == null || msg.isEmpty()) return;

            // Include throwable info if present
            Throwable thrown = event.getThrown();
            String line = thrown != null
                    ? msg + " | " + thrown.getClass().getSimpleName() + ": " + thrown.getMessage()
                    : msg;

            wsClient.sendLog(line);
        } catch (Exception ignored) {
            // Never throw from an appender
        }
    }
}
