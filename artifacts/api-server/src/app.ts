import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import authRouter from "./routes/auth";
import { requireAuth } from "./middleware/requireAuth";
import { sessionParser } from "./lib/session";
import { logger } from "./lib/logger";

const app: Express = express();

// Trust the Replit reverse proxy so secure cookies work in production
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(sessionParser);

// Health check — no auth required (used by deployment health checks)
app.get("/api/healthz", (_req, res) => {
  res.json({ status: "ok" });
});

// Auth routes — no auth required
app.use("/api", authRouter);

// All other API routes — require auth
app.use("/api", requireAuth, router);

export default app;
export { sessionParser };
