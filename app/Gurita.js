/**
 * Potongan tampilan gaya Gurita yang dipakai bersama oleh Dashboard,
 * Pesanan, Insight, Laporan Bulanan, dan halaman tambahan. Prinsipnya:
 * setiap angka diberi arti (pil "Aman"/"Tinggi") dan konteks (baris kecil
 * di bawahnya), bukan dipajang mentah.
 */

/** Kepala halaman: baris kecil di atas, judul, dan isi kanan (pilihan rentang). */
export function KepalaHalaman({ atas, judul, children }) {
  return (
    <div className="g-kepala">
      <div className="g-kepala-teks">
        {atas && <div className="g-atas">{atas}</div>}
        <h1 className="g-judul">{judul}</h1>
      </div>
      {children && <div className="g-kepala-kanan">{children}</div>}
    </div>
  );
}

/** Kartu bagian dengan judul dan keterangan kecil di kanan. */
export function Panel({ judul, meta, children, className = '', id }) {
  return (
    <section className={'g-panel ' + className} aria-labelledby={id ? id + '-j' : undefined} id={id}>
      {(judul || meta) && (
        <div className="g-panel-kepala">
          {judul && <h2 id={id ? id + '-j' : undefined}>{judul}</h2>}
          {meta && <span className="g-meta">{meta}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Nada pil penilaian. */
const NADA = { aman: 'b-pos', baik: 'b-pos', sedang: 'b-warn', tipis: 'b-warn', tinggi: 'b-neg', buruk: 'b-neg', info: 'b-info' };

export function Pil({ nada = 'info', children, title }) {
  return <span className={'badge ' + (NADA[nada] || nada)} title={title}>{children}</span>;
}

/** Kotak angka: label, pil penilaian opsional, nilai, dan satu baris konteks. */
export function KotakAngka({ label, nilai, sub, pil, nadaPil, warna }) {
  return (
    <div className="g-kotak">
      <div className="g-kotak-atas">
        <span className="g-label">{label}</span>
        {pil && <Pil nada={nadaPil}>{pil}</Pil>}
      </div>
      <div className="g-nilai num" style={warna ? { color: warna } : undefined}>{nilai}</div>
      {sub && <div className="g-sub">{sub}</div>}
    </div>
  );
}

/** Satu baris batang: nama, nilai, batang terhadap nilai terbesar, dan keterangan. */
export function BarisBatang({ nama, nilai, persen, sub, warna, href }) {
  const isi = (
    <>
      <div className="g-baris-atas"><span className="g-baris-nama" title={typeof nama === 'string' ? nama : undefined}>{nama}</span><b className="num">{nilai}</b></div>
      <div className="g-trek" aria-hidden="true">
        <i style={{ width: `${Math.max(0, Math.min(100, persen || 0)).toFixed(1)}%`,
                    ...(warna ? { background: warna } : {}) }} />
      </div>
      {sub && <div className="g-baris-sub">{sub}</div>}
    </>
  );
  return href
    ? <a className="g-baris g-baris-tautan" href={href}>{isi}</a>
    : <div className="g-baris">{isi}</div>;
}

/** Peringatan berwarna menurut dampak. */
export function KartuDampak({ dampak = 'sedang', judul, isi }) {
  return (
    <div className={'g-dampak g-dampak-' + dampak}>
      <div className="g-dampak-label">Dampak {dampak}</div>
      <div className="g-dampak-judul">{judul}</div>
      <div className="g-dampak-isi">{isi}</div>
    </div>
  );
}

/** Pesan kosong yang menyebut sebab dan langkah berikutnya. */
export function KosongKecil({ children }) {
  return <p className="g-kosong">{children}</p>;
}
