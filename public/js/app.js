/* Titik masuk tiap halaman. Data toko sudah dimuat dari server sebelum NADI.ready selesai. */
NADI.ready.then(() => {
  NADI.nav.init();
  NADI.utils.paintIcons();
});
