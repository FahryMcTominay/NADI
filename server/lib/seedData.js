/* Memuat data contoh yang sama persis dengan frontend (public/js/data.js) agar tidak ada duplikasi.
   utils.js dan data.js hanya membutuhkan objek window/NADI tanpa DOM, jadi bisa dijalankan di Node dengan vm. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadSeed() {
  const jsDir = path.join(__dirname, '..', '..', 'public', 'js');
  const context = { console };
  context.window = context; /* di browser, window === globalThis */
  vm.createContext(context);
  for (const file of ['utils.js', 'data.js']) {
    vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), context, { filename: file });
  }
  if (typeof context.NADI?.seed !== 'function') throw new Error('NADI.seed tidak ditemukan di public/js/data.js');
  /* JSON bolak-balik mengubah objek dari vm menjadi objek biasa. */
  return JSON.parse(JSON.stringify(context.NADI.seed()));
}

module.exports = { loadSeed };
