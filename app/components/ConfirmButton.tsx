'use client';

import { useEffect, useRef, useState } from 'react';

// Újrahasználható gomb megerősítő ablakkal ("Biztosan törölni akarod? Igen / Nem").
// A gombot egy <form> belsejébe kell tenni: a megerősítés után ez a komponens küldi el az űrlapot,
// ami a Server Actiont hívja. Megerősítés nélkül nem történik semmi.
// Kliensoldali komponens, mert a felugró ablakot a böngészőben kezeli.
export default function ConfirmButton({
  label,
  title,
  message,
  confirmLabel = 'Igen',
  className = '',
}: {
  label: string; // a gomb felirata
  title: string; // az ablak címe (a kérdés)
  message: string; // az ablak magyarázó szövege
  confirmLabel?: string; // a megerősítő gomb felirata
  className?: string; // a gomb megjelenése
}) {
  // Nyitva van-e az ablak
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Megnyitáskor a fókusz a "Nem" gombra kerül, így egy véletlen Enter nem töröl.
  // Az Esc billentyű bezárja az ablakot.
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    // Az ablak bezárásakor eltávolítjuk a billentyűfigyelőt
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const confirm = () => {
    setOpen(false);
    // Elküldi azt az űrlapot, amelyikben ez a gomb van (ez hívja meg a Server Actiont)
    triggerRef.current?.form?.requestSubmit();
  };

  return (
    <>
      {/* A gomb önmagában nem küld űrlapot (type="button"), csak megnyitja az ablakot */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </button>

      {open && (
        // Sötét háttér: a rá kattintás bezárja az ablakot
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setOpen(false)}
        >
          {/* Az ablak: akadálymentességi szerepkört kapott, hogy a képernyőolvasó felolvassa.
              A kattintás nem terjed tovább a háttérre, így az ablakra kattintva nem záródik be. */}
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            className="w-full max-w-md bg-white rounded-xl shadow-xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="confirm-title" className="text-lg font-bold text-gray-900">
              {title}
            </h2>
            <p id="confirm-message" className="text-sm text-gray-600 mt-2">
              {message}
            </p>

            <div className="flex justify-end gap-3 mt-6">
              <button
                ref={cancelRef}
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg text-sm font-semibold border border-gray-300 text-gray-700 hover:bg-gray-100"
              >
                Nem
              </button>
              <button
                type="button"
                onClick={confirm}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700"
              >
                {confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}