const { app, BrowserWindow, shell } = require("electron");
const { spawn } = require("node:child_process");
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

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on("error", () => {
          if (Date.now() - start > timeoutMs) {
            reject(new Error("Timed out waiting for Next.js server"));
          } else {
            setTimeout(check, 300);
          }
        });
    };
    check();
  });
}

async function startServer(port) {
  const standaloneServer = path.join(process.resourcesPath, "standalone", "server.js");
  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) return devUrl;

  const userDataDir = app.getPath("userData");
  serverProc = spawn(process.execPath, [standaloneServer], {
    cwd: path.dirname(standaloneServer),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      SPARKLING_USER_DATA: userDataDir
    },
    stdio: "ignore"
  });

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url);
  return url;
}

async function createWindow() {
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
