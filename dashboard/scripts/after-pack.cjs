const fs = require("node:fs");
const path = require("node:path");

exports.default = async function afterPack(context) {
  const projectDir = context.packager.projectDir;
  const standaloneNodeModules = path.join(projectDir, ".next", "standalone", "node_modules");

  if (!fs.existsSync(standaloneNodeModules)) {
    throw new Error(`Missing ${standaloneNodeModules}. Run \`npm run build\` before packaging.`);
  }

  let resourcesDir;
  if (context.electronPlatformName === "darwin") {
    const appName = `${context.packager.appInfo.productFilename}.app`;
    resourcesDir = path.join(context.appOutDir, appName, "Contents", "Resources");
  } else {
    resourcesDir = path.join(context.appOutDir, "resources");
  }

  const targetNodeModules = path.join(resourcesDir, "standalone", "node_modules");
  fs.mkdirSync(path.dirname(targetNodeModules), { recursive: true });
  fs.cpSync(standaloneNodeModules, targetNodeModules, {
    recursive: true,
    force: true,
    dereference: true
  });

  console.log(`[afterPack] Copied standalone node_modules to ${targetNodeModules}`);
};
