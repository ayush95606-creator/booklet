import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import { createServer } from "http";
import { randomUUID } from "crypto";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { createRateLimitMiddleware } from "./rateLimit";

const maxPhotoBytes = 5 * 1024 * 1024;
const uploadTimeoutMs = 30_000;
const maxJsonBody = "8mb";

type UploadResponse = { url?: string; error?: string };

async function readJsonResponse(response: Response): Promise<UploadResponse | null> {
  try {
    return await response.json() as UploadResponse;
  } catch {
    return null;
  }
}

const requestBodyErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (!req.path.startsWith("/api/")) {
    next(error);
    return;
  }
  const status = error && typeof error.status === "number" ? error.status : 400;
  const safeStatus = status === 413 || status === 415 ? status : 400;
  const message = safeStatus === 413
    ? "Request is too large. Choose fewer or smaller photos and retry."
    : safeStatus === 415
      ? "Compressed request bodies are not accepted. Please retry from Booklet."
      : "The request could not be read. Check the form and try again.";
  res.status(safeStatus).json({ error: message });
};

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  // Forwarded client-IP headers are not used until the platform's trusted proxy chain is documented.
  app.set("trust proxy", false);
  const server = createServer(app);

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    // Deliberately omit script-src until the platform's injected CDN/config sources are verified.
    // Preserve public Preview/Dashboard framing; do not add X-Frame-Options.
    res.setHeader(
      "Content-Security-Policy",
      "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://manus.computer https://*.manus.computer https://manus.im https://*.manus.im",
    );
    next();
  });

  // Throttle uploads before reading/decoding the JSON body.
  app.use("/api/book-photos", createRateLimitMiddleware(
    "book-photo-upload",
    40,
    60 * 60 * 1000,
    "Too many photo uploads. Please wait and try again later.",
  ));
  app.use("/api/trpc", createRateLimitMiddleware(
    "trpc-request",
    900,
    60 * 1000,
    "Booklet is receiving too many requests from this connection. Please wait a minute and try again.",
  ));
  app.use(express.json({ limit: maxJsonBody, inflate: false }));
  app.use(express.urlencoded({ limit: "128kb", extended: true, parameterLimit: 40 }));
  app.use(requestBodyErrorHandler);

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  app.post("/api/book-photos", async (req, res) => {
    const { contentType, base64 } = req.body ?? {};
    const mimeExt: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
    if (typeof contentType !== "string" || !mimeExt[contentType] || typeof base64 !== "string" || base64.length < 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      res.status(400).json({ error: "Choose a JPEG, PNG or WebP book photo and try again." });
      return;
    }

    const bytes = Buffer.from(base64, "base64");
    if (bytes.byteLength > maxPhotoBytes) {
      res.status(413).json({ error: "The prepared photo is too large. Choose another photo and try again." });
      return;
    }
    const signatureOk = contentType === "image/jpeg"
      ? bytes[0] === 0xff && bytes[1] === 0xd8
      : contentType === "image/png"
        ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if (!signatureOk) {
      res.status(400).json({ error: "That file is not a readable book photo. Choose a JPG, PNG or WebP." });
      return;
    }

    const apiUrl = process.env.MANUS_API_URL?.replace(/\/+$/, "");
    const apiKey = process.env.MANUS_API_KEY;
    if (!apiUrl || !apiKey) {
      res.status(503).json({ error: "Booklet photo storage is temporarily unavailable. Your form is still saved on this page; please retry shortly." });
      return;
    }

    const path = `booklet/submissions/${randomUUID()}.${mimeExt[contentType]}`;
    try {
      const presignResponse = await fetch(`${apiUrl}/v1/storage/presign/put?path=${encodeURIComponent(path)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(uploadTimeoutMs),
      });
      const presignBody = await readJsonResponse(presignResponse);
      if (!presignResponse.ok || !presignBody?.url) {
        console.error("[Booklet upload] Presign request failed", presignBody?.error ?? presignResponse.status);
        res.status(502).json({ error: "Booklet couldn't prepare photo storage. Check your connection and retry." });
        return;
      }

      let signedUrl: URL;
      try {
        signedUrl = new URL(presignBody.url);
      } catch {
        console.error("[Booklet upload] Storage service returned an invalid upload URL.");
        res.status(502).json({ error: "Photo storage returned an invalid upload link. Please retry." });
        return;
      }
      if (signedUrl.protocol !== "https:") {
        console.error("[Booklet upload] Storage service returned a non-HTTPS upload URL.");
        res.status(502).json({ error: "Photo storage returned an unsafe upload link. Please retry." });
        return;
      }

      const uploaded = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: bytes,
        signal: AbortSignal.timeout(uploadTimeoutMs),
      });
      if (!uploaded.ok) {
        console.error("[Booklet upload] Signed upload failed", uploaded.status);
        res.status(502).json({ error: "Photo storage couldn't finish this upload. Check your connection and retry." });
        return;
      }
      res.json({ photoUrl: `/manus-storage/${path}` });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      console.error("[Booklet upload] Storage request failed", timedOut ? "timeout" : error instanceof Error ? error.name : "unknown error");
      res.status(502).json({ error: timedOut ? "Photo upload took too long. Check your connection and retry; your form details are still here." : "Photo storage is temporarily unavailable. Check your connection and retry." });
    }
  });
  registerOAuthRoutes(app);
  app.use(
    "/api/trpc",
    createExpressMiddleware({ router: appRouter, createContext }),
  );

  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.headersTimeout = 15_000;
  server.requestTimeout = 60_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 100;
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
