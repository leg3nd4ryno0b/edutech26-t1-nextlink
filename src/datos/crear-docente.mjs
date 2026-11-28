// Genera la fila de nl_docentes (sal + hash PBKDF2-SHA256) para un docente FICTICIO de demo.
// La contraseña no se guarda en ningún lado: solo se imprime la sal y el hash.
// Uso: node crear-docente.mjs DOC-02 "Nombre ficticio" "Materia" "contraseña-de-demo"
import crypto from 'node:crypto';
const [,, codigo, nombre, materia, pass] = process.argv;
if (!/^DOC-\d{2}$/.test(codigo || '') || !pass || pass.length < 6) {
  console.error('Uso: node crear-docente.mjs DOC-## "Nombre ficticio" "Materia" "contraseña (6+ caracteres)"');
  process.exit(1);
}
const iteraciones = 100000;
const sal = crypto.randomBytes(16);
const hash = crypto.pbkdf2Sync(pass, sal, iteraciones, 32, 'sha256').toString('hex');
console.log(JSON.stringify({ codigo, nombre, materia, sal: sal.toString('hex'), hash, iteraciones, activo: true }, null, 2));
