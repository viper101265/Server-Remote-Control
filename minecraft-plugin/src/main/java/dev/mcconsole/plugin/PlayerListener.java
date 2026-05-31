package dev.mcconsole.plugin;

import org.bukkit.Bukkit;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;

import java.util.ArrayList;
import java.util.List;

/**
 * Listens to player join/quit events and pushes the updated player
 * list to the web dashboard via WebSocket.
 */
class PlayerListener implements Listener {

    private final MCConsolePlugin plugin;
    private final ConsoleWebSocketClient wsClient;

    PlayerListener(MCConsolePlugin plugin, ConsoleWebSocketClient wsClient) {
        this.plugin = plugin;
        this.wsClient = wsClient;
    }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onPlayerJoin(PlayerJoinEvent event) {
        // Delay 1 tick so the player is fully added to the online list
        plugin.getServer().getScheduler().runTaskLater(plugin, this::sendPlayerList, 1L);
    }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onPlayerQuit(PlayerQuitEvent event) {
        // Delay 1 tick so the player is removed from the online list
        plugin.getServer().getScheduler().runTaskLater(plugin, this::sendPlayerList, 1L);
    }

    public void sendPlayerList() {
        List<String> names = new ArrayList<>();
        for (org.bukkit.entity.Player p : Bukkit.getOnlinePlayers()) {
            names.add(p.getName());
        }
        wsClient.sendPlayers(names);
    }
}
