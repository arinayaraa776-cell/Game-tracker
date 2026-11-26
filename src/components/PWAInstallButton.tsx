import React, {useState} from 'react';
import {Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex min-h-[40px] items-center gap-2 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4" />
        <span>{compact ? 'Install' : 'Install Aplikasi'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:text-white whitespace-nowrap shrink-0"
      >
        <Smartphone className="h-4 w-4 text-sky-400" />
        <span>{compact ? 'Pasang App' : 'Pasang di Android / HP'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Pasang Game Tracker Offline
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-slate-300">
                <li className="flex items-center gap-2">
                  <Share className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>1. Ketuk tombol Share di Safari.</span>
                </li>
                <li>2. Pilih &ldquo;Add to Home Screen&rdquo;.</li>
                <li>3. Aplikasi siap berjalan offline di perangkat Anda.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm text-slate-300">
                <li>1. Buka menu browser Chrome di Android (ikon tiga titik).</li>
                <li>
                  2. Pilih <strong className="text-white">Install App</strong> atau{' '}
                  <strong className="text-white">Tambahkan ke Layar Utama</strong>.
                </li>
                <li>
                  3. Semua database SQLite tersimpan lokal di perangkat tanpa internet.
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};
