import { useEffect, useRef, useState, useCallback } from "react";
import { Send, TerminalSquare, Circle, RotateCcw, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";

type LogEntry = {
  id: number;
  text: string;
  kind: "log" | "command" | "system";
};

type HistoryEntry = {
  id: number;
  command: string;
  ts: string;
};

type Props = {
  onPlayersUpdate?: (players: string[]) => void;
  onLogout?: () => void;
};

export function ConsolePanel({ onPlayersUpdate, onLogout }: Props) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [pluginConnected, setPluginConnected] = useState(false);
  const [command, setCommand] = useState("");
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [sentHistory, setSentHistory] = useState<HistoryEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);
  const savedInput = useRef("");
  const prevPluginConnected = useRef<boolean | null>(null);
  const initialStatus = useRef(false);

  const addLog = useCallback((text: string, kind: LogEntry["kind"] = "log") => {
    setLogs(prev => {
      const next = [...prev, { id: nextId.current++, text, kind }];
      return next.length > 1000 ? next.slice(-1000) : next;
    });
  }, []);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/console-ws`;

    const connect = () => {
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setIsConnected(true);
        addLog("Connected to backend.", "system");
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string);

          if (data.type === "log") {
            addLog(data.line as string, "log");
          } else if (data.type === "status") {
            const connected = data.connected as boolean;
            setPluginConnected(connected);
            if (!initialStatus.current) {
              initialStatus.current = true;
              prevPluginConnected.current = connected;
            } else if (connected !== prevPluginConnected.current) {
              addLog(
                connected ? "Minecraft plugin connected." : "Minecraft plugin disconnected.",
                "system"
              );
              prevPluginConnected.current = connected;
            }
          } else if (data.type === "players") {
            onPlayersUpdate?.(data.players as string[]);
          }
        } catch {
          addLog((event.data as string), "log");
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        setPluginConnected(false);
        initialStatus.current = false;
        prevPluginConnected.current = null;
        addLog("Disconnected from backend. Reconnecting...", "system");
        setTimeout(connect, 3000);
      };

      ws.onerror = () => { ws.close(); };

      wsRef.current = ws;
    };

    connect();

    return () => {
      wsRef.current?.close();
    };
  }, [addLog, onPlayersUpdate]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!command.trim() || wsRef.current?.readyState !== WebSocket.OPEN) return;

    const cmd = command.trim();
    wsRef.current.send(JSON.stringify({ type: "command", command: cmd }));
    addLog(`> ${cmd}`, "command");

    setCmdHistory(prev => {
      const filtered = prev.filter(c => c !== cmd);
      return [...filtered, cmd].slice(-100);
    });
    setSentHistory(prev => [
      ...prev,
      {
        id: nextId.current++,
        command: cmd,
        ts: new Date().toLocaleTimeString("en-US", { hour12: false }),
      },
    ]);
    setHistoryIdx(-1);
    setCommand("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (cmdHistory.length === 0) return;

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (historyIdx === -1) {
        savedInput.current = command;
        const idx = cmdHistory.length - 1;
        setHistoryIdx(idx);
        setCommand(cmdHistory[idx]);
      } else if (historyIdx > 0) {
        const idx = historyIdx - 1;
        setHistoryIdx(idx);
        setCommand(cmdHistory[idx]);
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIdx === -1) return;
      if (historyIdx < cmdHistory.length - 1) {
        const idx = historyIdx + 1;
        setHistoryIdx(idx);
        setCommand(cmdHistory[idx]);
      } else {
        setHistoryIdx(-1);
        setCommand(savedInput.current);
      }
    }
  };

  const logColor = (kind: LogEntry["kind"]) => {
    if (kind === "command") return "text-amber-400";
    if (kind === "system") return "text-cyan-400 italic";
    return "text-green-400";
  };

  return (
    <div className="flex flex-col h-full bg-[#0a0a0a] text-green-400 font-mono text-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-[#111] shrink-0">
        <div className="flex items-center gap-2 text-foreground font-sans">
          <TerminalSquare className="w-4 h-4 text-muted-foreground" />
          <span className="font-semibold text-sm">Server Console</span>
        </div>
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLogs([])}
            data-testid="button-clear"
            className="h-6 text-xs text-muted-foreground hover:text-foreground hover:bg-[#222]"
          >
            <RotateCcw className="w-3 h-3 mr-1" /> Clear
          </Button>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-sans">
            <Circle className={`w-2 h-2 fill-current ${isConnected ? "text-green-500" : "text-red-500"}`} />
            Backend
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-sans">
            <Circle className={`w-2 h-2 fill-current ${pluginConnected ? "text-green-500" : "text-red-500"}`} />
            Plugin
          </div>
          {onLogout && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onLogout}
              data-testid="button-logout"
              title="Logout"
              className="h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-[#222]"
            >
              <LogOut className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="console" className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-3 mt-2 mb-0 h-7 bg-[#111] border border-border rounded w-fit shrink-0">
          <TabsTrigger value="console" className="text-xs h-5 px-3 data-[state=active]:bg-[#1a1a1a]">Console</TabsTrigger>
          <TabsTrigger value="history" data-testid="tab-history" className="text-xs h-5 px-3 data-[state=active]:bg-[#1a1a1a]">
            History {sentHistory.length > 0 && <span className="ml-1 text-muted-foreground">({sentHistory.length})</span>}
          </TabsTrigger>
        </TabsList>

        {/* Console tab */}
        <TabsContent value="console" className="flex-1 overflow-hidden mt-0 data-[state=inactive]:hidden">
          <div className="h-full overflow-y-auto p-4 space-y-0.5" style={{ scrollbarWidth: "thin" }}>
            {logs.length === 0 && (
              <div className="text-muted-foreground italic text-xs">Waiting for console output...</div>
            )}
            {logs.map(log => (
              <div
                key={log.id}
                data-testid={`log-line-${log.kind}`}
                className={`whitespace-pre-wrap break-all leading-5 ${logColor(log.kind)}`}
              >
                {log.text}
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        </TabsContent>

        {/* History tab */}
        <TabsContent value="history" className="flex-1 overflow-hidden mt-0 data-[state=inactive]:hidden">
          <ScrollArea className="h-full">
            <div className="p-4 space-y-1">
              {sentHistory.length === 0 ? (
                <div className="text-muted-foreground italic text-xs">No commands sent yet.</div>
              ) : (
                [...sentHistory].reverse().map(entry => (
                  <div
                    key={entry.id}
                    className="flex items-baseline gap-3 py-1 border-b border-border/30 last:border-0"
                  >
                    <span className="text-muted-foreground text-xs shrink-0 font-sans">{entry.ts}</span>
                    <span className="text-amber-400 text-xs truncate">{entry.command}</span>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>

      {/* Command input */}
      <div className="p-3 border-t border-border bg-[#111] shrink-0">
        <form onSubmit={handleSend} className="flex items-center gap-2">
          <div className="text-muted-foreground ml-1">{">"}</div>
          <Input
            value={command}
            onChange={e => { setCommand(e.target.value); setHistoryIdx(-1); }}
            onKeyDown={handleKeyDown}
            placeholder="Enter command... (↑↓ for history)"
            data-testid="input-command"
            className="flex-1 bg-transparent border-none shadow-none focus-visible:ring-0 text-green-400 placeholder:text-muted-foreground/50 h-8 font-mono text-sm"
            autoComplete="off"
            spellCheck={false}
          />
          <Button
            type="submit"
            size="icon"
            variant="ghost"
            data-testid="button-send"
            disabled={!command.trim() || !isConnected}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            <Send className="w-4 h-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
