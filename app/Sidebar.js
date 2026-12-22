'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import Logo from './Logo';
import { IClose } from './Icons';
import { MENU, anakDibuka } from './menu';

/**
 * Angka ringkas untuk lencana sidebar.
 *
 * "999+" tidak berguna: tab Selesai berisi puluhan ribu, dan yang ingin
 * dilihat orang adalah skalanya. Ribuan diringkas jadi "35,8rb"; jumlah
 * persisnya ada di tooltip.
 */
function ringkasAngka(n) {
  if (n < 1000) return String(n);
  if (n < 1000000) {
    const rb = n / 1000;
    return (rb < 10 ? rb.toFixed(1).replace('.', ',') : Math.round(rb)) + 'rb';
  }
  return (n / 1000000).toFixed(1).replace('.', ',') + 'jt';
}

/**
 * Di layar lebar sidebar selalu tampil. Di HP (di bawah 900px) ia menjadi
 * lembar menu satu layar penuh yang dibuka dari tombol garis tiga di topbar;
 * Escape atau tombol tutup mengembalikan fokus ke tombol pembukanya.
 */
export default function Sidebar({ open = false, onTutup, peran = 'pemilik', nama = '', rute = ['*'],
                                  hitung = null }) {
  const path = usePathname();
  const cari = useSearchParams();
  const tutupRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    tutupRef.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') onTutup?.(); };
    document.addEventListener('keydown', esc);
    document.body.classList.add('menu-terbuka');
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.classList.remove('menu-terbuka');
    };
  }, [open, onTutup]);

  const bolehLihat = (href) => rute.includes('*')
    ? true
    : rute.some((r) => (r === '/' ? href === '/' : href === r || href.startsWith(r + '/')));

  return (
    <aside id="menu-utama" className={'sidebar' + (open ? ' open' : '')}
           aria-label="Menu" {...(open ? { role: 'dialog', 'aria-modal': true } : {})}>
      <div className="menu-head">
        <button ref={tutupRef} type="button" className="ikon-btn" onClick={onTutup} aria-label="Tutup menu">
          <IClose width={20} height={20} />
        </button>
        <span className="menu-judul">Menu</span>
        <span className="menu-siapa">{[nama, peran].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="brand"><Logo /><span className="sub">Seller</span></div>
      <nav className="nav" aria-label="Navigasi utama">
        {MENU.map((g) => {
          const item = g.item.filter((x) => bolehLihat(x.href));
          if (!item.length) return null;
          return (
            <div className="nav-group" key={g.grup}>
              <div className="nav-label">{g.grup}</div>
              {item.map(({ href, label, Icon, anak, baru, kunci }) => {
                const aktif = href === '/' ? path === '/'
                  : path === href || path.startsWith(href + '/')
                    || (anak || []).some((a) => a.href.split('?')[0] === path);
                return (
                  <div key={href}>
                    <Link href={href} className="nav-item" onClick={onTutup}
                          {...(aktif ? { 'aria-current': 'page' } : {})}>
                      <Icon aria-hidden="true" />
                      <span className="nav-teks">{label}</span>
                      {kunci && hitung?.[kunci] > 0 ? (
                        <span className="nav-tunggu" title={`${hitung[kunci].toLocaleString('id-ID')} pembeli menunggu balasan`}>
                          {ringkasAngka(hitung[kunci])}<span className="sr"> pembeli menunggu balasan</span>
                        </span>
                      ) : baru && <span className="nav-baru">Baru</span>}
                      {!baru && anak && !aktif && (
                        <span className="nav-jml" aria-label={`${anak.length} sub-menu`}>{anak.length} ›</span>
                      )}
                    </Link>
                    {aktif && anak && (
                      <div className="nav-anak">
                        {anak.filter((a) => bolehLihat(a.href.split('?')[0])).map((a) => {
                          const dibuka = anakDibuka(a, path, cari);
                          const n = a.kunci && hitung ? hitung[a.kunci] : null;
                          return (
                            <Link key={a.href} href={a.href}
                                  className={'nav-sub' + (dibuka ? ' aktif' : '')}
                                  {...(dibuka ? { 'aria-current': 'page' } : {})}
                                  onClick={onTutup}>
                              <span>{a.label}</span>
                              {a.baru && <span className="nav-baru">Baru</span>}
                              {n > 0 && <span className="nav-n" title={`${n.toLocaleString('id-ID')} pesanan`}>
                                {ringkasAngka(n)}
                              </span>}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
