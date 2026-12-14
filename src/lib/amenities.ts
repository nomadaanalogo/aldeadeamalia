import type { AmenityIcon } from './types';

/** Servicios que se pueden tildar en /admin para cada casa, con su texto. */
export const AMENITY_OPTIONS: { icon: AmenityIcon; label: string }[] = [
  { icon: 'wifi', label: 'WiFi de alta velocidad' },
  { icon: 'kitchen', label: 'Cocina totalmente equipada' },
  { icon: 'parking', label: 'Cochera privada' },
  { icon: 'garden', label: 'Jardín / patio' },
  { icon: 'grill', label: 'Parrilla' },
  { icon: 'heating', label: 'Calefacción' },
  { icon: 'ac', label: 'Aire acondicionado' },
  { icon: 'tv', label: 'Smart TV' },
  { icon: 'washer', label: 'Lavarropas' },
  { icon: 'pool', label: 'Pileta' },
  { icon: 'pets', label: 'Se aceptan mascotas' },
  { icon: 'beach', label: 'Cerca de la playa' },
];
