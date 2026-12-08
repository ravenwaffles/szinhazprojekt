'use client';

import { useState } from 'react';

// Egy már meglévő előadás adatai (szerkesztéskor kapjuk meg)
export type ShowFieldValue = { id?: string; startTime: string; location: string };

// Az előadások dinamikus listája az esemény űrlapján.
// Minden sor azonos nevű mezőket küld (showId, showStartTime, showLocation),
// a szerveren formData.getAll(...)-lal olvashatók ki, sorrendben.
type Row = ShowFieldValue & { key: number };

export default function ShowFields({ initial }: { initial?: ShowFieldValue[] }) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial?.length
      ? initial.map((show, i) => ({ ...show, key: i }))
      : [{ key: 0, startTime: '', location: '' }]
  );

  // Új sor: a helyszínt átveszi az előzőből, mert többnyire ugyanott van az előadás
  const addRow = () =>
    setRows((r) => [
      ...r,
      { key: Date.now(), startTime: '', location: r[r.length - 1]?.location ?? '' },
    ]);

  const removeRow = (key: number) => setRows((r) => r.filter((row) => row.key !== key));

  const update = (key: number, field: 'startTime' | 'location', value: string) =>
    setRows((r) => r.map((row) => (row.key === key ? { ...row, [field]: value } : row)));

  const input = 'w-full p-2.5 border rounded-lg bg-white text-sm';
  const label = 'block text-xs font-semibold text-gray-700 mb-1';

  return (
    <div className="space-y-4">
      {rows.map((row, i) => (
        <div key={row.key}>
          {/* Meglévő előadás azonosítója, új sornál üres */}
          <input type="hidden" name="showId" value={row.id ?? ''} />
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-700">{i + 1}. előadás</h3>
            {/* Legalább egy előadásnak maradnia kell */}
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => removeRow(row.key)}
                className="text-xs font-semibold text-red-600 hover:underline"
              >
                Eltávolítás
              </button>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor={`start-${row.key}`} className={label}>Időpont</label>
              <input
                id={`start-${row.key}`}
                type="datetime-local"
                name="showStartTime"
                max="9999-12-31T23:59"
                value={row.startTime}
                onChange={(e) => update(row.key, 'startTime', e.target.value)}
                required
                className={input}
              />
            </div>
            <div>
              <label htmlFor={`loc-${row.key}`} className={label}>Helyszín</label>
              <input
                id={`loc-${row.key}`}
                name="showLocation"
                value={row.location}
                onChange={(e) => update(row.key, 'location', e.target.value)}
                required
                className={input}
              />
            </div>
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        className="w-full border-2 border-dashed border-gray-300 rounded-lg py-3 text-sm font-semibold text-gray-600 hover:border-indigo-600 hover:text-indigo-600 transition"
      >
        + Előadás hozzáadása
      </button>
    </div>
  );
}