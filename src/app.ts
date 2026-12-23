import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFoundHandler } from "./middlewares/not-found.js";
import { apiRateLimiter } from "./middlewares/rate-limit.js";
import { apiRouter } from "./routes/index.js";
import { sendSuccess } from "./utils/api-response.js";

const app = express();

// Trust single proxy hop (Render / Vercel rewrite) so rate limiting keys real client IPs
app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get("/", (_req, res) => {
  sendSuccess(res, {
    message: "Pitchora API",
    data: {
      name: "pitchora-server",
      version: "1.0.0",
    },
  });
});

app.use("/api/v1", apiRateLimiter, apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export { app };
