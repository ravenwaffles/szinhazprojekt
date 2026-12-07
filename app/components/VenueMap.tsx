'use client';

import { useState } from 'react';
import { SEAT_SIZE, getVenue, venueLayout } from '@/lib/venues';

// Egy szék megjelenése a térképen (a színeket a hívó számolja ki)
export type MapSeat = {
  id: string;
  x: number;
  y: number;
  fill: string;
  stroke: string;
  strokeWidth?: number;
  title: string; // tooltip és képernyőolvasó felirat
  disabled?: boolean;
  selected?: boolean;
};

// Nézőtér-térkép SVG-ben: színpad, szekciófeliratok, sorszámok és a székek, nagyítással.
// Ugyanezt használja a látogatói ülésrend és az admin szerkesztő előnézete.
export default function VenueMap({
  venueKey,
  seats,
  onSeatClick,
}: {
  venueKey: string;
  seats: MapSeat[];
  onSeatClick?: (id: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const venue = getVenue(venueKey);
  if (!venue) return null;

  const layout = venueLayout(venue);
  const vb = layout.viewBox;
  const st = layout.stage;
  const half = SEAT_SIZE / 2;
  const btn = 'w-8 h-8 rounded-lg border border-gray-300 bg-white text-gray-700 font-bold hover:bg-gray-100';

  return (
    <div>
      {/* Nagyítás */}
      <div className="flex justify-end gap-2 mb-2">
        <button type="button" className={btn} aria-label="Kicsinyítés" onClick={() => setZoom((z) => Math.max(1, z - 0.5))}>
          −
        </button>
        <button type="button" className={btn} aria-label="Nagyítás" onClick={() => setZoom((z) => Math.min(4, z + 0.5))}>
          +
        </button>
        <button type="button" className={`${btn} text-xs w-auto px-2`} onClick={() => setZoom(1)}>
          Alaphelyzet
        </button>
      </div>

      {/* Nagyításkor a térkép görgethető */}
      <div className="overflow-auto rounded-lg border border-gray-100 bg-white">
        <svg
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          style={{ width: `${zoom * 100}%`, height: 'auto', display: 'block' }}
          role="group"
          aria-label="Nézőtér"
        >
          {/* Színpad */}
          <polygon
            points={`${st.x},${st.y} ${st.x + st.w},${st.y} ${st.x + st.w * 0.9},${st.y + st.h} ${st.x + st.w * 0.1},${st.y + st.h}`}
            fill="#e5e7eb"
            stroke="#9ca3af"
          />
          <text
            x={st.x + st.w / 2}
            y={st.y + st.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="16"
            fontWeight="bold"
            fill="#4b5563"
          >
            SZÍNPAD
          </text>

          {/* Szekciófeliratok */}
          {layout.zoneLabels.map((l, i) => (
            <text key={i} x={l.x} y={l.y} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#4b5563">
              {l.text}
            </text>
          ))}

          {/* Sorszámok */}
          {layout.rowLabels.map((l, i) => (
            <text key={i} x={l.x} y={l.y} textAnchor="middle" dominantBaseline="central" fontSize="8" fill="#9ca3af">
              {l.text}
            </text>
          ))}

          {/* Székek */}
          {seats.map((s) => {
            const clickable = !!onSeatClick && !s.disabled;
            return (
              <rect
                key={s.id}
                x={s.x - half}
                y={s.y - half}
                width={SEAT_SIZE}
                height={SEAT_SIZE}
                rx={3}
                fill={s.fill}
                stroke={s.stroke}
                strokeWidth={s.strokeWidth ?? 1}
                className={clickable ? 'cursor-pointer hover:opacity-70' : ''}
                role={onSeatClick ? 'button' : undefined}
                tabIndex={clickable ? 0 : undefined}
                aria-label={s.title}
                aria-pressed={onSeatClick ? !!s.selected : undefined}
                aria-disabled={s.disabled ? true : undefined}
                onClick={clickable ? () => onSeatClick(s.id) : undefined}
                onKeyDown={
                  clickable
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSeatClick(s.id);
                        }
                      }
                    : undefined
                }
              >
                <title>{s.title}</title>
              </rect>
            );
          })}
        </svg>
      </div>
    </div>
  );
}