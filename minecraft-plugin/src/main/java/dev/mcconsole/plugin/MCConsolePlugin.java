package dev.mcconsole.plugin;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.Logger;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.ArrayList;
import java.util.List;

public class MCConsolePlugin extends JavaPlugin {

    private ConsoleWebSocketClient wsClient;
    private ConsoleLog4jAppender log4jAppender;
    private PlayerListener playerListener;

    @Override
    public void onEnable() {
        saveDefaultConfig();

        String rawUrl = getConfig().getString("backend-url", "wss://your-app.replit.app/plugin-ws");
        int reconnectDelay = getConfig().getInt("reconnect-delay", 5);
        boolean debug = getConfig().getBoolean("debug", false);

        // Auto-fix common mistake: user pastes https:// or http:// URL instead of wss:// / ws://
        String backendUrl = rawUrl;
        if (backendUrl.startsWith("wss://https://") || backendUrl.startsWith("wss://http://")) {
            backendUrl = backendUrl.replaceFirst("wss://https://", "wss://").replaceFirst("wss://http://", "ws://");
            getLogger().warning("backend-url had a double protocol — auto-corrected. Update your config.yml.");
        } else if (backendUrl.startsWith("https://")) {
            backendUrl = "wss://" + backendUrl.substring("https://".length());
            getLogger().warning("backend-url started with https:// — auto-corrected to wss://. Update your config.yml.");
        } else if (backendUrl.startsWith("http://")) {
            backendUrl = "ws://" + backendUrl.substring("http://".length());
            getLogger().warning("backend-url started with http:// — auto-corrected to ws://. Update your config.yml.");
        }

        getLogger().info("MCConsole starting — connecting to: " + backendUrl);

        wsClient = new ConsoleWebSocketClient(this, backendUrl, reconnectDelay, debug);

        // When connected, send the current player list
        wsClient.setConnectCallback(() -> {
            List<String> names = new ArrayList<>();
            for (org.bukkit.entity.Player p : getServer().getOnlinePlayers()) {
                names.add(p.getName());
            }
            wsClient.sendPlayers(names);
        });

        wsClient.connectAsync();

        // Attach Log4j2 appender to capture ALL server console output
        try {
            Logger rootLogger = (Logger) LogManager.getRootLogger();
            log4jAppender = new ConsoleLog4jAppender(wsClient);
            log4jAppender.start();
            rootLogger.addAppender(log4jAppender);
            getLogger().info("MCConsole: Log4j2 console capture active.");
        } catch (Exception e) {
            getLogger().warning("MCConsole: Could not attach Log4j2 appender: " + e.getMessage());
        }

        // Register player join/quit listener
        playerListener = new PlayerListener(this, wsClient);
        getServer().getPluginManager().registerEvents(playerListener, this);

        getLogger().info("MCConsole enabled. Console streaming active.");
    }

    @Override
    public void onDisable() {
        // Detach Log4j2 appender
        if (log4jAppender != null) {
            try {
                Logger rootLogger = (Logger) LogManager.getRootLogger();
                rootLogger.removeAppender(log4jAppender);
                log4jAppender.stop();
            } catch (Exception ignored) {}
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
                wsClient.setConnectCallback(() -> {
                    List<String> names = new ArrayList<>();
                    for (org.bukkit.entity.Player p : getServer().getOnlinePlayers()) {
                        names.add(p.getName());
                    }
                    wsClient.sendPlayers(names);
                });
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
