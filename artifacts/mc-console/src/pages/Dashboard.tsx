import { ConsolePanel } from "@/components/ConsolePanel";
import { SchedulerSidebar } from "@/components/SchedulerSidebar";

export default function Dashboard() {
  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background dark text-foreground selection:bg-primary/30">
      <div className="flex-1 min-w-[60%] border-r border-border shadow-[4px_0_24px_rgba(0,0,0,0.5)] z-10">
        <ConsolePanel />
      </div>
      <div className="w-[40%] min-w-[320px] max-w-[500px]">
        <SchedulerSidebar />
      </div>
    </div>
  );
}
