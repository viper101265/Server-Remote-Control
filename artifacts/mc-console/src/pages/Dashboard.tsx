import { useState, useCallback } from "react";
import { ConsolePanel } from "@/components/ConsolePanel";
import { SchedulerSidebar } from "@/components/SchedulerSidebar";

type Props = {
  onLogout: () => void;
};

export default function Dashboard({ onLogout }: Props) {
  const [players, setPlayers] = useState<string[]>([]);

  const handlePlayersUpdate = useCallback((updated: string[]) => {
    setPlayers(updated);
  }, []);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background dark text-foreground selection:bg-primary/30">
      <div className="flex-1 min-w-[55%] border-r border-border shadow-[4px_0_24px_rgba(0,0,0,0.5)] z-10">
        <ConsolePanel onPlayersUpdate={handlePlayersUpdate} onLogout={onLogout} />
      </div>
      <div className="w-[45%] min-w-[300px] max-w-[520px]">
        <SchedulerSidebar players={players} />
      </div>
    </div>
  );
}
