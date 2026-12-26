import express from "express";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://w.soundcloud.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "media-src 'self' https:",
  "frame-src https://w.soundcloud.com https://bandcamp.com",
  "connect-src 'self' https://w.soundcloud.com",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

const STATIC_OPTS = { index: false, dotfiles: "deny", maxAge: "1h" };

export function createApp(options = {}) {
  const audioDir = options.audioDir || path.join(__dirname, "audio");
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    next();
  });

  // Allowlist: only these static mounts are exposed. Everything else is a 404.
  app.use("/css", express.static(path.join(__dirname, "css"), STATIC_OPTS));
  app.use("/js", express.static(path.join(__dirname, "js"), STATIC_OPTS));
  app.use("/audio", express.static(audioDir, { ...STATIC_OPTS, immutable: true }));

  app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
  });

  app.use((req, res) => {
    res.status(404).type("text/plain; charset=utf-8").send("Not found");
  });

  return app;
}

export function startServer(options = {}) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || "127.0.0.1";
  const app = createApp(options);
  return app.listen(port, host, () => {
    console.log(`OST Player → http://${host}:${port}`);
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  startServer();
}
