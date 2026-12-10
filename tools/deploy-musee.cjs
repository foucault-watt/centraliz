// Le Musée weighs ~60 MB and rarely changes: when the server already holds the
// same files, they are neither deleted nor sent again.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const GAME_DIR = 'games/le-musee';
const MANIFEST = '.deploy-manifest.json';

const relativeTo = (target, file) => path.relative(target.localDir, file).split(path.sep).join('/');
const isGameFile = (target, file) => relativeTo(target, file).startsWith(`${GAME_DIR}/`);

// Contents, not names or dates: each build rewrites the files, and the `?v=` of
// the game URLs only covers part of them.
function gameManifest(target) {
  const files = {};
  for (const file of target.files.filter(file => isGameFile(target, file))) {
    const data = fs.readFileSync(file);
    files[relativeTo(target, file).slice(GAME_DIR.length + 1)] = { size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  }
  return Object.keys(files).length ? JSON.stringify(files) : null;
}

// The manifest is written after a complete upload only; sizes catch files that
// were changed or removed on the server since.
async function sameRemoteGame(sftp, target, manifest) {
  const dir = path.posix.join(target.remoteDir, GAME_DIR);
  const record = path.posix.join(dir, MANIFEST);
  if (await sftp.exists(record) !== '-' || (await sftp.get(record)).toString() !== manifest) return false;
  const sizes = new Map((await sftp.list(dir)).filter(item => item.type === '-').map(item => [item.name, item.size]));
  return Object.entries(JSON.parse(manifest)).every(([name, { size }]) => sizes.get(name) === size);
}

async function removeAllExcept(sftp, dir, [keep, ...rest]) {
  for (const item of await sftp.list(dir)) {
    const entry = path.posix.join(dir, item.name);
    if (item.name === keep && item.type === 'd') {
      if (rest.length) await removeAllExcept(sftp, entry, rest);
    } else if (item.type === 'd') await sftp.rmdir(entry, true);
    else await sftp.delete(entry);
  }
}

// Empties the public directory before the upload. Returns what is left to send.
async function replaceFrontend(sftp, target) {
  const manifest = gameManifest(target);
  const kept = Boolean(manifest) && await sameRemoteGame(sftp, target, manifest);
  if (kept) await removeAllExcept(sftp, target.remoteDir, GAME_DIR.split('/'));
  else if (await sftp.exists(target.remoteDir)) await sftp.rmdir(target.remoteDir, true);
  const files = kept ? target.files.filter(file => !isGameFile(target, file)) : target.files;
  return {
    kept,
    upload: { ...target, files, bytes: files.reduce((sum, file) => sum + fs.statSync(file).size, 0) },
    async record() {
      if (manifest && !kept) await sftp.put(Buffer.from(manifest), path.posix.join(target.remoteDir, GAME_DIR, MANIFEST));
    },
  };
}

module.exports = { replaceFrontend };
