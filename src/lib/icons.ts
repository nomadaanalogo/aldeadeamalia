import type { AmenityIcon } from './types';

/** Trazos SVG (viewBox 24x24, stroke) de los iconos de servicios. Los usan AmenityIcon.astro y los resultados del buscador. */
export const AMENITY_ICON_PATHS: Record<AmenityIcon, string> = {
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8 15.7a6 6 0 0 1 8 0M11.3 18.8a2 2 0 0 1 1.4 0M12 19h.01',
  kitchen: 'M7 3v7a2 2 0 0 0 4 0V3M9 10v11M17 3c-1.5 1.5-2 3-2 5s.7 3 2 4v9',
  parking: 'M6 4h6a4 4 0 0 1 0 8H9v8M9 4v16',
  pool: 'M3 17c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0M6 12l6-8 6 8',
  ac: 'M12 3v18M4.5 6.5l15 11M19.5 6.5l-15 11M3 12h18',
  tv: 'M4 5h16v11H4zM9 20h6M12 16v4',
  washer: 'M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM7 6h.01M12 14a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  pets: 'M8 9.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM16 9.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM5 14a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 5 14ZM19 14a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM12 21c-3 0-5-1.6-5-3.8 0-2 1.8-3.4 2.6-4.6.6-.9.9-1.6 2.4-1.6s1.8.7 2.4 1.6c.8 1.2 2.6 2.6 2.6 4.6 0 2.2-2 3.8-5 3.8Z',
  garden: 'M12 21V10M12 10C12 6 9 4 5 4c0 4 3 6 7 6ZM12 13c0-4 3-6 7-6 0 4-3 6-7 6Z',
  grill: 'M4 11h16M6 11a6 6 0 0 0 12 0M9 11V7a1 1 0 0 1 2 0M13 7a1 1 0 0 1 2 0v4M9 19l-1 2M15 19l1 2M10 15v2M14 15v2',
  beach: 'M12 2c3 3 5 7 5 11a5 5 0 0 1-10 0c0-4 2-8 5-11ZM12 13v9M4 22c2-2 5-3 8-3s6 1 8 3',
  heating: 'M12 2c1.5 2 2 3.5 1 5.5-.7 1.4-.2 2.5 1 3.5 1.7-2 2-4 1-6.5 3 2 5 5.5 5 9a7 7 0 1 1-14 0c0-2 .8-3.6 2-5 0 2 1 3 2.5 3S12 10 12 8c-1-2-1-4 0-6Z',
};
