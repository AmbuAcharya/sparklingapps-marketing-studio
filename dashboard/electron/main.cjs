const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

let serverProc = null;
let mainWin = null;

function findFreePort(preferred = 3456) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", () => {
      const srv2 = net.createServer();
      srv2.listen(0, "127.0.0.1", () => {
        const port = srv2.address().port;
        srv2.close(() => resolve(port));
      });
    });
    srv.listen(preferred, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(url, proc, getLogs, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };

    if (proc) {
      proc.once("error", (err) => {
        finish(new Error(`Failed to spawn Next.js server: ${err.message}\n\n${getLogs()}`));
      });
      proc.once("exit", (code, signal) => {
        finish(
          new Error(
            `Next.js server exited early (code=${code}, signal=${signal}).\n\n${getLogs()}`
          )
        );
      });
    }

    const check = () => {
      if (settled) return;
      http
        .get(url, (res) => {
          res.resume();
          finish();
        })
        .on("error", () => {
          if (settled) return;
          if (Date.now() - start > timeoutMs) {
            finish(new Error(`Timed out waiting for Next.js server.\n\n${getLogs()}`));
          } else {
            setTimeout(check, 300);
          }
        });
    };
    check();
  });
}

async function startServer(port) {
  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) return devUrl;

  const standaloneServer = path.join(process.resourcesPath, "standalone", "server.js");
  if (!fs.existsSync(standaloneServer)) {
    throw new Error(`Missing packaged server at:\n${standaloneServer}`);
  }

  const userDataDir = app.getPath("userData");
  fs.mkdirSync(userDataDir, { recursive: true });
  const logFile = path.join(userDataDir, "server.log");
  const logChunks = [];
  const appendLog = (chunk) => {
    const text = chunk.toString();
    logChunks.push(text);
    if (logChunks.length > 100) logChunks.shift();
    try {
      fs.appendFileSync(logFile, text);
    } catch {
      // ignore log write errors
    }
  };
  try {
    fs.writeFileSync(logFile, `[${new Date().toISOString()}] Starting ${standaloneServer}\n`);
  } catch {
    // ignore
  }

  serverProc = spawn(process.execPath, [standaloneServer], {
    cwd: path.dirname(standaloneServer),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      SPARKLING_USER_DATA: userDataDir
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });

  serverProc.stdout?.on("data", appendLog);
  serverProc.stderr?.on("data", appendLog);

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url, serverProc, () => logChunks.join("").trim());
  return url;
}

async function createWindow() {
  try {
    const port = await findFreePort(3456);
    const url = await startServer(port);

    mainWin = new BrowserWindow({
      width: 1440,
      height: 920,
      title: "Sparkling Marketing Studio",
      backgroundColor: "#020617",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    mainWin.webContents.setWindowOpenHandler(({ url: target }) => {
      shell.openExternal(target);
      return { action: "deny" };
    });

    await mainWin.loadURL(url);
  } catch (err) {
    const message = err instanceof Error ? err.stack || err.message : String(err);
    dialog.showErrorBox("Sparkling Marketing Studio failed to start", message);
    app.quit();
  }
}

app.whenReady().then(createWindow);

app.on("before-quit", () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
});

app.on("window-all-closed", () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});
