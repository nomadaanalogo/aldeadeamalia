export interface DateRange {
  /** ISO date string (yyyy-mm-dd), inclusive */
  start: string;
  /** ISO date string (yyyy-mm-dd), exclusive (checkout day, matches iCal DTEND) */
  end: string;
}

export interface PropertyPhoto {
  /** Id en la base (solo fotos guardadas en D1). */
  id?: number;
  alt: string;
  /** URL pública: /casas/... (fotos iniciales en public/) o /fotos/<id> (subidas desde el panel). */
  url: string;
}

export interface PropertyAmenity {
  icon: AmenityIcon;
  label: string;
}

export interface SeasonRate {
  /** ISO date (yyyy-mm-dd), inclusive */
  start: string;
  /** ISO date (yyyy-mm-dd), inclusive */
  end: string;
  pricePerNight: number;
}

export type AmenityIcon =
  | 'wifi'
  | 'kitchen'
  | 'parking'
  | 'pool'
  | 'ac'
  | 'tv'
  | 'washer'
  | 'pets'
  | 'garden'
  | 'grill'
  | 'beach'
  | 'heating';

export interface Property {
  id: string;
  /** URL slug, also used as the /api/availability/[slug] key */
  slug: string;
  name: string;
  tagline: string;
  description: string;
  capacity: {
    guests: number;
    bedrooms: number;
    beds: number;
    bathrooms: number;
  };
  amenities: PropertyAmenity[];
  pricing: {
    currency: 'ARS' | 'USD';
    seasons: SeasonRate[];
    minNights: number;
  };
  /**
   * Calendarios iCal que exportan Booking y Airbnb. Se importan en /api/availability/[slug]
   * y se cruzan con las reservas/bloqueos propios (base D1).
   */
  icalFeeds?: Partial<Record<ExternalChannel, string>>;
  /** International format, digits only, no leading + (e.g. 5492235550123) */
  whatsappNumber: string;
  photos: PropertyPhoto[];
}

/** Canales externos cuyo calendario se importa por iCal. */
export type ExternalChannel = 'booking' | 'airbnb';

/** Origen de un rango ocupado: un canal externo, o la base propia (reservas web y bloqueos manuales). */
export type BusySource = ExternalChannel | 'web' | 'manual';
