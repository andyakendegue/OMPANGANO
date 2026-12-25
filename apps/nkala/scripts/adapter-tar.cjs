/**
 * tar 8 (sans faille connue) reçoit l'archive par l'option `input` ; Expo 54 la lui envoie encore comme un flux (tar 7).
 * Lancé après chaque installation (package.json, postinstall) : adapte ce seul appel d'@expo/cli, sinon `expo prebuild` et EAS échouent.
 * À retirer quand Expo appellera tar 8 lui-même. S'arrête en erreur si le code d'Expo a changé.
 */
const fs = require('node:fs'), path = require('node:path');
const expo = path.dirname(require.resolve('expo/package.json'));
const cli = path.dirname(require.resolve('@expo/cli/package.json', { paths: [expo] }));
const f = path.join(cli, 'build/src/utils/npm.js');
const avant = `    await pipeline(stream, transformStream, (0, _tar().extract)({
        cwd,`;
const apres = `    /* nkala : tar 8 */ await Promise.all([pipeline(stream, transformStream), (0, _tar().extract)({
        input: transformStream,
        cwd,`;
const finAvant = `        strip: strip ?? 1
    }, fileList));`, finApres = `        strip: strip ?? 1
    }, fileList)]);`;
const s = fs.readFileSync(f, 'utf8');
if (s.includes('/* nkala : tar 8 */')) process.exit(0);
if (!s.includes(avant) || !s.includes(finAvant)) { console.error('adapter-tar : le code d\'@expo/cli a changé, vérifier que tar 8 est accepté puis retirer ou adapter ce script.'); process.exit(1); }
fs.writeFileSync(f, s.replace(avant, apres).replace(finAvant, finApres));
console.log('adapter-tar : @expo/cli adapté à tar 8.');
