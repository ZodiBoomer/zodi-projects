const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const packageJson = require(path.join(root, 'package.json'));
const entry = path.join(root, 'index.js');

test('le point d’entrée ZodiBot existe', () => {
  assert.ok(fs.existsSync(entry), 'discord-bot/index.js doit être présent');
});

test('la commande start pointe vers le point d’entrée attendu', () => {
  assert.equal(packageJson.scripts.start, 'node index.js');
});

test('le fichier principal passe la vérification syntaxique Node.js', () => {
  const result = spawnSync(process.execPath, ['--check', entry], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout || 'node --check a échoué');
});

test('le bot lit le token Discord depuis l’environnement', () => {
  const source = fs.readFileSync(entry, 'utf8');
  assert.match(source, /process\.env\.DISCORD_TOKEN/);
});

test('aucune dépendance runtime Electron ou dotenv n’est requise', () => {
  assert.equal(packageJson.dependencies?.electron, undefined);
  assert.equal(packageJson.devDependencies?.electron, undefined);
  assert.equal(packageJson.dependencies?.dotenv, undefined);
  assert.equal(packageJson.devDependencies?.dotenv, undefined);
});
