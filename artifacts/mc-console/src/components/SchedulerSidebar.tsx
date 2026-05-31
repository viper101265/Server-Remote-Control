import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarClock, Plus, Trash2, Clock, Circle, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListScheduledCommands,
  useGetUpcomingCommands,
  useCreateScheduledCommand,
  useDeleteScheduledCommand,
  useUpdateScheduledCommand,
  getListScheduledCommandsQueryKey,
  getGetUpcomingCommandsQueryKey,
} from "@workspace/api-client-react";
import type { ScheduledCommand } from "@workspace/api-client-react/src/generated/api.schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Props = {
  players: string[];
};

function formatCST(dateStr: string) {
  try {
    const d = parseISO(dateStr);
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function SchedulerSidebar({ players }: Props) {
  const queryClient = useQueryClient();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newCmd, setNewCmd] = useState({
    command: "",
    label: "",
    scheduledAt: "",
    repeat: "once" as "once" | "daily" | "weekly",
    enabled: true,
  });

  const { data: commands, isLoading: loadingCommands } = useListScheduledCommands({ query: { queryKey: getListScheduledCommandsQueryKey() } });
  const { data: upcoming, isLoading: loadingUpcoming } = useGetUpcomingCommands({ query: { queryKey: getGetUpcomingCommandsQueryKey() } });

  const createCmd = useCreateScheduledCommand();
  const updateCmd = useUpdateScheduledCommand();
  const deleteCmd = useDeleteScheduledCommand();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListScheduledCommandsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetUpcomingCommandsQueryKey() });
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const isoDate = newCmd.scheduledAt ? new Date(newCmd.scheduledAt).toISOString() : "";
    createCmd.mutate({
      data: { command: newCmd.command, label: newCmd.label || undefined, scheduledAt: isoDate, repeat: newCmd.repeat, enabled: newCmd.enabled },
    }, {
      onSuccess: () => {
        setIsAddOpen(false);
        setNewCmd({ command: "", label: "", scheduledAt: "", repeat: "once", enabled: true });
        invalidate();
      },
    });
  };

  const handleToggle = (cmd: ScheduledCommand) => {
    updateCmd.mutate({ id: cmd.id, data: { enabled: !cmd.enabled } }, { onSuccess: invalidate });
  };

  const handleDelete = (id: number) => {
    deleteCmd.mutate({ id }, { onSuccess: invalidate });
  };

  const renderCommandRow = (cmd: ScheduledCommand) => (
    <div key={cmd.id} className="group flex flex-col gap-2 p-3 bg-card border border-border rounded-md transition-colors hover:border-muted-foreground/30">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-card-foreground truncate">{cmd.label || cmd.command}</span>
            <Badge variant="outline" className="text-[10px] h-5 uppercase px-1.5 font-mono bg-muted/50 text-muted-foreground">
              {cmd.repeat}
            </Badge>
          </div>
          {cmd.label && (
            <div className="text-xs text-muted-foreground font-mono mt-0.5 truncate bg-[#0f0f0f] px-1 py-0.5 rounded border border-border">
              /{cmd.command}
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-2 text-xs text-muted-foreground">
            <Clock className="w-3 h-3" />
            {formatCST(cmd.scheduledAt)}
          </div>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <Switch
            checked={cmd.enabled}
            onCheckedChange={() => handleToggle(cmd)}
            disabled={updateCmd.isPending}
            className="data-[state=checked]:bg-primary"
          />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => handleDelete(cmd.id)}
            disabled={deleteCmd.isPending}
            data-testid={`button-delete-${cmd.id}`}
            className="w-7 h-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-background font-sans">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card shrink-0">
        <div className="flex items-center gap-2 text-card-foreground">
          <CalendarClock className="w-4 h-4 text-primary" />
          <span className="font-semibold text-sm">Scheduler</span>
        </div>
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="h-7 text-xs font-semibold" data-testid="button-new-task">
              <Plus className="w-3 h-3 mr-1" /> New Task
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px] bg-card border-border text-card-foreground font-sans">
            <DialogHeader>
              <DialogTitle>Schedule Command</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label htmlFor="command">Command (without /)</Label>
                <Input
                  id="command"
                  required
                  placeholder="say Hello World"
                  value={newCmd.command}
                  onChange={e => setNewCmd({ ...newCmd, command: e.target.value })}
                  className="font-mono bg-background"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="label">Label (optional)</Label>
                <Input
                  id="label"
                  placeholder="Daily Greeting"
                  value={newCmd.label}
                  onChange={e => setNewCmd({ ...newCmd, label: e.target.value })}
                  className="bg-background"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="datetime">Date & Time (CST)</Label>
                  <Input
                    id="datetime"
                    type="datetime-local"
                    required
                    value={newCmd.scheduledAt}
                    onChange={e => setNewCmd({ ...newCmd, scheduledAt: e.target.value })}
                    className="bg-background text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Repeat</Label>
                  <Select value={newCmd.repeat} onValueChange={(v: "once" | "daily" | "weekly") => setNewCmd({ ...newCmd, repeat: v })}>
                    <SelectTrigger className="bg-background"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="once">Once</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border mt-4">
                <div className="flex items-center space-x-2">
                  <Switch
                    id="enabled"
                    checked={newCmd.enabled}
                    onCheckedChange={v => setNewCmd({ ...newCmd, enabled: v })}
                    className="data-[state=checked]:bg-primary"
                  />
                  <Label htmlFor="enabled">Enabled</Label>
                </div>
                <Button type="submit" disabled={createCmd.isPending || !newCmd.command || !newCmd.scheduledAt}>
                  {createCmd.isPending ? "Scheduling..." : "Schedule Task"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-6">
          {/* Upcoming */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              Next 24 Hours
              <span className="flex-1 h-px bg-border" />
            </h3>
            {loadingUpcoming ? (
              <div className="text-sm text-muted-foreground animate-pulse">Loading...</div>
            ) : !upcoming?.length ? (
              <div className="text-sm text-muted-foreground italic bg-muted/20 p-3 rounded border border-border/50 text-center">No upcoming tasks.</div>
            ) : (
              <div className="space-y-2">{upcoming.map(renderCommandRow)}</div>
            )}
          </div>

          {/* All Tasks */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              All Tasks
              <span className="flex-1 h-px bg-border" />
            </h3>
            {loadingCommands ? (
              <div className="text-sm text-muted-foreground animate-pulse">Loading...</div>
            ) : !commands?.length ? (
              <div className="text-sm text-muted-foreground italic bg-muted/20 p-3 rounded border border-border/50 text-center">No scheduled tasks.</div>
            ) : (
              <div className="space-y-2">{commands.map(renderCommandRow)}</div>
            )}
          </div>

          {/* Players Online */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Users className="w-3 h-3" />
              Players Online
              <span className="text-xs normal-case font-mono text-primary">{players.length}</span>
              <span className="flex-1 h-px bg-border" />
            </h3>
            {players.length === 0 ? (
              <div className="text-sm text-muted-foreground italic bg-muted/20 p-3 rounded border border-border/50 text-center">No players online.</div>
            ) : (
              <div className="space-y-1">
                {players.map(name => (
                  <div
                    key={name}
                    data-testid={`player-${name}`}
                    className="flex items-center gap-2.5 px-2.5 py-2 text-sm rounded bg-muted/10 border border-border/40"
                  >
                    <Circle className="w-2 h-2 fill-current text-green-500 shrink-0" />
                    <span className="font-mono text-card-foreground text-xs">{name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
