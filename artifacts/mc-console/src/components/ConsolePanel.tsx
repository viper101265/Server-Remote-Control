import { useEffect, useRef, useState } from "react";
import { Send, TerminalSquare, Circle, Trash2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type LogEntry = {
  id: number;
  text: string;
};

export function ConsolePanel() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [pluginConnected, setPluginConnected] = useState(false);
  const [command, setCommand] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/console-ws`;
    
    const connect = () => {
      const ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        setIsConnected(true);
        setLogs(prev => [...prev, { id: nextId.current++, text: "Connected to console websocket." }]);
      };
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "log") {
            setLogs(prev => {
              const newLogs = [...prev, { id: nextId.current++, text: data.line }];
              if (newLogs.length > 1000) {
                return newLogs.slice(newLogs.length - 1000);
              }
              return newLogs;
            });
          } else if (data.type === "status") {
            setPluginConnected(data.connected);
          }
        } catch (e) {
          // Fallback if not JSON
          setLogs(prev => {
            const newLogs = [...prev, { id: nextId.current++, text: event.data }];
            if (newLogs.length > 1000) return newLogs.slice(newLogs.length - 1000);
            return newLogs;
          });
        }
      };
      
      ws.onclose = () => {
        setIsConnected(false);
        setPluginConnected(false);
        setLogs(prev => [...prev, { id: nextId.current++, text: "Disconnected from console websocket. Reconnecting..." }]);
        setTimeout(connect, 3000);
      };
      
      ws.onerror = () => {
        ws.close();
      };
      
      wsRef.current = ws;
    };
    
    connect();
    
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs]);

  const handleSendCommand = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!command.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    
    wsRef.current.send(JSON.stringify({ type: "command", command: command.trim() }));
    setLogs(prev => [...prev, { id: nextId.current++, text: `> ${command.trim()}` }]);
    setCommand("");
  };

  const handleClear = () => {
    setLogs([]);
  };

  return (
    <div className="flex flex-col h-full bg-[#0a0a0a] border-r border-border text-green-400 font-mono text-sm relative">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-[#111] shrink-0">
        <div className="flex items-center gap-2 text-foreground font-sans">
          <TerminalSquare className="w-4 h-4 text-muted-foreground" />
          <span className="font-semibold text-sm">Server Console</span>
        </div>
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={handleClear} className="h-6 text-xs text-muted-foreground hover:text-foreground hover:bg-[#222]">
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
        </div>
      </div>

      {/* Log Output */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1 scrollbar-thin">
        {logs.length === 0 && (
          <div className="text-muted-foreground italic">Waiting for logs...</div>
        )}
        {logs.map((log) => (
          <div key={log.id} className="whitespace-pre-wrap break-all">{log.text}</div>
        ))}
        <div ref={logEndRef} />
      </div>

      {/* Command Input */}
      <div className="p-3 border-t border-border bg-[#111] shrink-0">
        <form onSubmit={handleSendCommand} className="flex items-center gap-2">
          <div className="text-muted-foreground ml-1">{'>'}</div>
          <Input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Enter command..."
            className="flex-1 bg-transparent border-none shadow-none focus-visible:ring-0 text-green-400 placeholder:text-muted-foreground/50 h-8 font-mono"
            autoComplete="off"
            spellCheck="false"
          />
          <Button type="submit" size="icon" variant="ghost" disabled={!command.trim() || !isConnected} className="h-8 w-8 text-muted-foreground hover:text-foreground">
            <Send className="w-4 h-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
