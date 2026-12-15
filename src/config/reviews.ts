/**
 * Reseñas reales, copiadas textualmente de Booking y Google (no corregir ni reescribir).
 * Los puntajes y las cantidades son los publicados en diciembre de 2026: actualizarlos a mano.
 */
export interface Review {
  source: 'booking' | 'google';
  author: string;
  detail: string;
  text: string;
}

export const BOOKING_SCORE = {
  score: '9,6',
  label: 'Excepcional',
  count: 15,
  categories: [
    { label: 'Personal', score: 9.7 },
    { label: 'Instalaciones y servicios', score: 9.3 },
    { label: 'Limpieza', score: 9.6 },
    { label: 'Confort', score: 9.2 },
    { label: 'Relación calidad-precio', score: 9.7 },
    { label: 'Ubicación', score: 8.1 },
  ],
};

export const GOOGLE_SCORE = { score: '5,0', count: 23 };

export const REVIEWS: Review[] = [
  {
    source: 'google',
    author: 'Martina Gallego Vega',
    detail: '5/5',
    text: 'Hermoso lugar, con mucho encanto y una atención cálida y personalizada, atendido por sus propios dueños, que hacen que uno se sienta como en casa. Se nota el amor, la dedicación y el cuidado que ponen en cada detalle. ¡Un lugar súper recomendable, al que sin dudas volveríamos! gracias Amalia por la hermosa estadia!',
  },
  {
    source: 'booking',
    author: 'Tamara',
    detail: 'Argentina',
    text: 'La atención de Amalia y su familia!\nMuy atentos y la comodidad en el lugar fue hermosa',
  },
  {
    source: 'google',
    author: 'Cecilia Sosa',
    detail: '5/5',
    text: 'Quiero recomendar a La Aldea de Amalia para tus próximas vacaciones! Si estas buscando tranquilidad, este lugar en Mar del Plata es perfecto! Amalia es super cálida! Una experiencia inolvidable, para volver siempre! 10 de 10 😍🤗…',
  },
  {
    source: 'booking',
    author: 'Jorge',
    detail: 'Argentina',
    text: 'la amabilidad de los dueños es excelente y la casa cómoda',
  },
  {
    source: 'google',
    author: 'Ana Petruchelli',
    detail: '5/5',
    text: 'Es un lugar especial...lleno de luz y naturaleza. Con mucho amor en cada sector...súper cómodo.\nLa dueña es sumamente amable y cordial…',
  },
  {
    source: 'booking',
    author: 'Galeano',
    detail: 'Argentina',
    text: 'Excelente atención de parte de Juan y su familia, muy buena la habitación completa y cómoda',
  },
];
