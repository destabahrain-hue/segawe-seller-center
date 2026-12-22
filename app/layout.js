import './globals.css';

export const metadata = {
  title: 'Segawe Seller Center',
  description: 'Pusat kendali toko Shopee PT Segawe Jaya Mulia',
  manifest: '/manifest.webmanifest',
  // Supaya saat dipasang di iPhone judulnya pendek dan bar statusnya menyatu.
  appleWebApp: { capable: true, title: 'Segawe', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};
export const viewport = {
  width: 'device-width', initialScale: 1,
  // viewportFit cover + padding aman di CSS = konten tidak tertutup notch.
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#4361FF' },
    { media: '(prefers-color-scheme: dark)', color: '#0F1320' },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="id" data-theme="light">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" />
        {/* Cegah kedip tema sebelum React jalan */}
        <script dangerouslySetInnerHTML={{ __html:
          `try{var t=localStorage.getItem('nsc.theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark');if(localStorage.getItem('nsc.sembunyi')==='1')document.documentElement.setAttribute('data-sembunyi','');}catch(e){}` }} />
      </head>
      <body>
        {/* Service uji Railway memakai salinan database tanpa token toko. Pita ini mencegah
            orang mengira sedang bekerja di Segawe sungguhan. */}
        {process.env.MODE_UJI === '1' && (
          <div role="note" style={{ position: 'sticky', top: 0, zIndex: 1000, background: '#B45309', color: '#fff',
            textAlign: 'center', fontWeight: 700, fontSize: 13, padding: '6px 12px' }}>
            SERVICE UJI. Data salinan, tidak tersambung ke Shopee. Perubahan di sini tidak memengaruhi toko.
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
