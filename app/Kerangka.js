'use client';
import { useCallback, useRef, useState } from 'react';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

/** Bagian klien kerangka: memegang status buka-tutup menu HP. */
export default function Kerangka({ sidebar, topbar, children }) {
  const [buka, setBuka] = useState(false);
  const pemicu = useRef(null);

  const tutup = useCallback(() => {
    setBuka(false);
    pemicu.current?.focus();
  }, []);

  return (
    <div className="shell">
      <Sidebar {...sidebar} open={buka} onTutup={tutup} />
      <div className="main">
        <Topbar {...topbar} menuBuka={buka}
                onMenu={(e) => { pemicu.current = e.currentTarget; setBuka(true); }} />
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
