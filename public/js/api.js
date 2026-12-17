/* Pembungkus fetch ke backend NADI.
   - credentials: 'same-origin' -> cookie sesi HttpOnly ikut terkirim.
   - Header X-Requested-With: 'nadi' -> bukti permintaan berasal dari aplikasi ini (perlindungan CSRF). */
window.NADI = window.NADI || {};

NADI.api = (() => {
  async function request(method, url, body) {
    const headers = { Accept: 'application/json', 'X-Requested-With': 'nadi' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        credentials: 'same-origin',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }

    let data = null;
    try { data = await response.json(); } catch { /* respons bukan JSON */ }

    if (!response.ok || !data || data.ok === false) {
      const error = new Error(data?.error || `Permintaan gagal (kode ${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  return {
    get: (url) => request('GET', url),
    post: (url, body = {}) => request('POST', url, body),
    put: (url, body = {}) => request('PUT', url, body),
    patch: (url, body = {}) => request('PATCH', url, body),
    del: (url) => request('DELETE', url),
  };
})();
