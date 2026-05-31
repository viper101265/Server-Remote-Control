package dev.mcconsole.plugin;

import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

public class MCConsolePlugin extends JavaPlugin {

    private ConsoleWebSocketClient wsClient;
    private ConsoleLogHandler logHandler;

    @Override
    public void onEnable() {
        saveDefaultConfig();

        String rawUrl = getConfig().getString("backend-url", "wss://your-app.replit.app/plugin-ws");
        int reconnectDelay = getConfig().getInt("reconnect-delay", 5);
        boolean debug = getConfig().getBoolean("debug", false);

        // Auto-fix common mistake: user pastes https:// or http:// URL instead of wss:// / ws://
        String backendUrl = rawUrl;
        if (backendUrl.startsWith("https://")) {
            backendUrl = "wss://" + backendUrl.substring("https://".length());
            getLogger().warning("backend-url started with https:// — auto-corrected to wss://. Update your config.yml to avoid this warning.");
        } else if (backendUrl.startsWith("http://")) {
            backendUrl = "ws://" + backendUrl.substring("http://".length());
            getLogger().warning("backend-url started with http:// — auto-corrected to ws://. Update your config.yml to avoid this warning.");
        } else if (backendUrl.startsWith("wss://https://") || backendUrl.startsWith("wss://http://")) {
            // Double-protocol: wss://https://... — strip the inner scheme
            backendUrl = backendUrl.replaceFirst("wss://https://", "wss://").replaceFirst("wss://http://", "ws://");
            getLogger().warning("backend-url had a double protocol (e.g. wss://https://...) — auto-corrected. Update your config.yml.");
        }

        getLogger().info("MCConsole starting — connecting to: " + backendUrl);

        wsClient = new ConsoleWebSocketClient(this, backendUrl, reconnectDelay, debug);
        wsClient.connectAsync();

        // Attach a log handler to the root logger so we capture all console output
        logHandler = new ConsoleLogHandler(wsClient);
        Logger rootLogger = Logger.getLogger("");
        rootLogger.addHandler(logHandler);

        getLogger().info("MCConsole enabled. Console streaming active.");
    }

    @Override
    public void onDisable() {
        if (logHandler != null) {
            Logger.getLogger("").removeHandler(logHandler);
        }
        if (wsClient != null) {
            wsClient.shutdown();
        }
        getLogger().info("MCConsole disabled.");
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!command.getName().equalsIgnoreCase("mcconsole")) return false;

        if (args.length == 0) {
            sender.sendMessage("[MCConsole] Usage: /mcconsole <reload|status>");
            return true;
        }

        switch (args[0].toLowerCase()) {
            case "reload":
                reloadConfig();
                String newUrl = getConfig().getString("backend-url", "");
                wsClient.shutdown();
                wsClient = new ConsoleWebSocketClient(this,
                        newUrl,
                        getConfig().getInt("reconnect-delay", 5),
                        getConfig().getBoolean("debug", false));
                wsClient.connectAsync();
                sender.sendMessage("[MCConsole] Reloaded and reconnecting to: " + newUrl);
                break;
            case "status":
                boolean connected = wsClient != null && wsClient.isConnected();
                sender.sendMessage("[MCConsole] Backend connection: " + (connected ? "CONNECTED" : "DISCONNECTED"));
                break;
            default:
                sender.sendMessage("[MCConsole] Unknown sub-command. Usage: /mcconsole <reload|status>");
        }
        return true;
    }
}
