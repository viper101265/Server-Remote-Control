import { useState } from "react";
import { TerminalSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  onLogin: () => void;
};

export default function LoginPage({ onLogin }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        credentials: "include",
      });
      if (res.ok) {
        onLogin();
      } else {
        setError("Invalid username or password.");
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center h-[100dvh] bg-background text-foreground font-mono">
      <div className="w-80 space-y-6">
        <div className="flex items-center gap-3 mb-2">
          <TerminalSquare className="w-6 h-6 text-green-400" />
          <span className="text-lg font-semibold text-foreground">MC Console</span>
        </div>

        <div className="border border-border bg-card rounded-md p-6 space-y-5">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">Authentication required</p>
            <div className="h-px bg-border" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="username" className="text-xs text-muted-foreground uppercase tracking-wider">Username</Label>
              <Input
                id="username"
                data-testid="input-username"
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="bg-background border-border font-mono text-sm h-9"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs text-muted-foreground uppercase tracking-wider">Password</Label>
              <Input
                id="password"
                data-testid="input-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="bg-background border-border font-mono text-sm h-9"
                required
              />
            </div>

            {error && (
              <p data-testid="text-login-error" className="text-xs text-red-400 font-sans">{error}</p>
            )}

            <Button
              type="submit"
              data-testid="button-login"
              disabled={loading || !username || !password}
              className="w-full h-9 text-sm font-semibold"
            >
              {loading ? "Authenticating..." : "Login"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
