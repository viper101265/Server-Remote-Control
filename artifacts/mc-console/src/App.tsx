import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Dashboard from "@/pages/Dashboard";
import LoginPage from "@/pages/LoginPage";
import NotFound from "@/pages/not-found";
import { useEffect, useState, useCallback } from "react";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error: unknown) => {
        // Don't retry on 401
        if (error && typeof error === "object" && "status" in error && (error as { status: number }).status === 401) {
          return false;
        }
        return failureCount < 2;
      },
    },
  },
});

type AuthState = "loading" | "authenticated" | "unauthenticated";

function useAuth() {
  const [state, setState] = useState<AuthState>("loading");

  const check = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      const data = await res.json() as { authenticated: boolean };
      setState(data.authenticated ? "authenticated" : "unauthenticated");
    } catch {
      setState("unauthenticated");
    }
  }, []);

  useEffect(() => { check(); }, [check]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    queryClient.clear();
    setState("unauthenticated");
  }, []);

  return { state, check, logout };
}

function App() {
  const { state, check, logout } = useAuth();

  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  if (state === "loading") {
    return (
      <div className="flex items-center justify-center h-[100dvh] bg-background dark text-muted-foreground font-mono text-sm">
        Loading...
      </div>
    );
  }

  if (state === "unauthenticated") {
    return (
      <div className="dark bg-background min-h-[100dvh]">
        <LoginPage onLogin={check} />
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Switch>
            <Route path="/" component={() => <Dashboard onLogout={logout} />} />
            <Route component={NotFound} />
          </Switch>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
