import fs from 'node:fs';
import path from 'node:path';

const distDirectory = path.resolve(process.argv[2] || 'app/dist');
const weightsDirectory = path.join(distDirectory, 'weights');
const manifestNames = [
  'ssd_mobilenetv1_model-weights_manifest.json',
  'face_landmark_68_model-weights_manifest.json',
  'age_gender_model-weights_manifest.json',
  'face_recognition_model-weights_manifest.json',
];

const fail = message => {
  process.stderr.write('Native renderer asset verification failed: ' + message + '\n');
  process.exitCode = 1;
};

for (const name of ['renderer.prod.js', 'renderer.css']) {
  const filePath = path.join(distDirectory, name);
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) fail(name + ' is missing, not a regular file, or empty.');
  } catch (_error) {
    fail(name + ' is missing.');
  }
}


// A separate file URL for the header icon prevents WKWebView canvas export.
const rendererPath = path.join(distDirectory, 'renderer.prod.js');
if (fs.existsSync(rendererPath) && fs.statSync(rendererPath).isFile()) {
  const icon = fs.readFileSync(new URL('../resources/icon.png', import.meta.url), 'base64');
  if (!fs.readFileSync(rendererPath, 'utf8').includes(`data:image/png;base64,${icon}`)) {
    fail('The contact sheet header must embed the application icon for canvas export.');
  }
}

const rendererCssPath = path.join(distDirectory, 'renderer.css');
try {
  const css = fs.readFileSync(rendererCssPath, 'utf8');
  if (/@import\s*['"](?:https?:|\/\/)/i.test(css)) {
    fail('renderer.css imports a remote stylesheet');
  }
  const cssUrlPattern = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;
  let verifiedCssAssetCount = 0;

  for (const match of css.matchAll(cssUrlPattern)) {
    const rawUrl = match[2].trim();
    if (/^(?:https?:|\/\/)/i.test(rawUrl)) {
      fail(`renderer.css references a remote asset: ${rawUrl}`);
    }
    if (/^(?:data:|https?:|\/\/|#|blob:)/i.test(rawUrl)) continue;

    const pathPart = decodeURIComponent(rawUrl.split(/[?#]/, 1)[0]);
    if (!pathPart) continue;

    const assetPath = path.resolve(path.dirname(rendererCssPath), pathPart);
    const relativeAssetPath = path.relative(distDirectory, assetPath);
    if (
      relativeAssetPath === '..' ||
      relativeAssetPath.startsWith('..' + path.sep) ||
      path.isAbsolute(relativeAssetPath)
    ) {
      fail('renderer.css references an asset outside the dist directory: ' + rawUrl);
      continue;
    }

    try {
      const stat = fs.statSync(assetPath);
      if (!stat.isFile() || stat.size === 0) {
        fail('renderer.css references a missing, empty, or non-file asset: ' + rawUrl);
        continue;
      }
      verifiedCssAssetCount += 1;
    } catch (_error) {
      fail('renderer.css references a missing asset: ' + rawUrl);
    }
  }

  process.stdout.write('Verified renderer.css local assets: ' + verifiedCssAssetCount + '.\n');
} catch (error) {
  fail('renderer.css could not be read for asset URL verification: ' + error.message);
}

let verifiedShardCount = 0;
for (const manifestName of manifestNames) {
  const manifestPath = path.join(weightsDirectory, manifestName);
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    fail(manifestName + ' could not be read as JSON: ' + error.message);
    continue;
  }

  if (!Array.isArray(manifest) || manifest.length === 0) {
    fail(manifestName + ' must contain a non-empty weight manifest array.');
    continue;
  }

  let manifestShardCount = 0;
  let weightCount = 0;
  for (const group of manifest) {
    if (!group || !Array.isArray(group.weights) || group.weights.length === 0) {
      fail(manifestName + ' contains a weight group without tensor definitions.');
      continue;
    }
    weightCount += group.weights.length;
    if (!Array.isArray(group.paths) || group.paths.length === 0) {
      fail(manifestName + ' contains a weight group without shard paths.');
      continue;
    }

    for (const shardName of group.paths) {
      if (typeof shardName !== 'string' || shardName.trim() === '') {
        fail(manifestName + ' contains an invalid shard path.');
        continue;
      }
      const shardPath = path.resolve(weightsDirectory, shardName);
      const relative = path.relative(weightsDirectory, shardPath);
      if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) {
        fail(manifestName + ' references a shard outside the weights directory.');
        continue;
      }
      try {
        const stat = fs.statSync(shardPath);
        if (!stat.isFile() || stat.size === 0) {
          fail(shardName + ' is missing, not a regular file, or empty.');
          continue;
        }
        manifestShardCount += 1;
        verifiedShardCount += 1;
      } catch (_error) {
        fail(shardName + ' is missing.');
      }
    }
  }

  if (weightCount === 0 || manifestShardCount === 0) {
    fail(manifestName + ' does not describe any usable tensors/shards.');
  } else {
    process.stdout.write(
      'Verified ' + manifestName + ': ' + weightCount +
      ' tensors, ' + manifestShardCount + ' model shard(s).\n',
    );
  }
}

if (process.exitCode) process.exit(process.exitCode);

process.stdout.write(
  'Native renderer assets are complete: ' + verifiedShardCount +
  ' face-model shard(s), renderer JS and CSS.\n',
);
