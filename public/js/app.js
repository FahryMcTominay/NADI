/* Titik masuk tiap halaman. */
NADI.ready.then(() => {
  NADI.db.load();
  NADI.nav.init();
  NADI.utils.paintIcons();
  if (!NADI.db.isPersistent()) NADI.ui.toast('Penyimpanan browser tidak tersedia. Perubahan tidak akan tersimpan.', 'warning');
});
