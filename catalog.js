/*
 * Catálogo editable de Daily Edit.
 *
 * Las categorías, subcategorías y colores que usa la aplicación se leen de
 * este archivo. Para cambiar las listas cerradas basta con editar los arrays
 * de abajo; no hace falta tocar la lógica de la app.
 */
var WARDROBE_CATALOG = {
  categories: [
    {
      id: 'superior',
      nombre: 'Superior',
      subcategorias: [
        'Camiseta',
        'Polo',
        'Camisa',
        'Blusa',
        'Top',
        'Body',
        'Jersey',
        'Cárdigan',
        'Sudadera',
        'Chaqueta',
        'Blazer',
        'Abrigo',
        'Gabardina',
        'Chaleco',
        'Vestido',
        'Mono',
        'Otro'
      ]
    },
    {
      id: 'inferior',
      nombre: 'Inferior',
      subcategorias: [
        'Pantalón',
        'Vaqueros',
        'Falda',
        'Shorts',
        'Leggings',
        'Culottes',
        'Otro'
      ]
    },
    {
      id: 'zapatos',
      nombre: 'Zapatos',
      subcategorias: [
        'Zapatillas',
        'Botas',
        'Botines',
        'Sandalias',
        'Chanclas',
        'Tacones',
        'Bailarinas',
        'Mocasines',
        'Zapatos de vestir',
        'Alpargatas',
        'Otro'
      ]
    },
    {
      id: 'accesorios',
      nombre: 'Accesorios',
      subcategorias: [
        'Bolso',
        'Mochila',
        'Cinturón',
        'Bufanda',
        'Pañuelo',
        'Sombrero',
        'Gorro',
        'Guantes',
        'Gafas',
        'Reloj',
        'Joyería',
        'Otro'
      ]
    }
  ],

  /* Paleta predefinida. Añade o cambia objetos { id, nombre, hex } aquí. */
  colors: [
    { id: 'blanco', nombre: 'Blanco', hex: '#f7f7f5', neutro: true },
    { id: 'crudo', nombre: 'Crudo', hex: '#f1e9dc', neutro: true },
    { id: 'beige', nombre: 'Beige', hex: '#d6c3a5', neutro: true },
    { id: 'camel', nombre: 'Camel', hex: '#c19a6b', neutro: true },
    { id: 'marron', nombre: 'Marrón', hex: '#7b4b2a', neutro: true },
    { id: 'chocolate', nombre: 'Chocolate', hex: '#4b2e2a', neutro: true },
    { id: 'gris', nombre: 'Gris', hex: '#9ca3af', neutro: true },
    { id: 'negro', nombre: 'Negro', hex: '#1d1d1b', neutro: true },
    { id: 'azul_marino', nombre: 'Azul marino', hex: '#1e3a5f', neutro: true },
    { id: 'azul', nombre: 'Azul', hex: '#2563eb', neutro: false },
    { id: 'celeste', nombre: 'Celeste', hex: '#93c5fd', neutro: false },
    { id: 'verde', nombre: 'Verde', hex: '#438a5e', neutro: false },
    { id: 'kaqui', nombre: 'Caqui', hex: '#8a8f5b', neutro: true },
    { id: 'rojo', nombre: 'Rojo', hex: '#c0392b', neutro: false },
    { id: 'burdeos', nombre: 'Burdeos', hex: '#7f1d2d', neutro: false },
    { id: 'rosa', nombre: 'Rosa', hex: '#e58aa8', neutro: false },
    { id: 'morado', nombre: 'Morado', hex: '#7c5cbf', neutro: false },
    { id: 'amarillo', nombre: 'Amarillo', hex: '#e0b43c', neutro: false },
    { id: 'naranja', nombre: 'Naranja', hex: '#e07a3f', neutro: false },
    { id: 'estampado', nombre: 'Estampado / Multicolor', hex: '#c084fc', multicolor: true, neutro: false }
  ],

  /*
   * Compatibilidad con prendas guardadas antes de la reorganización.
   * No se reescriben sus datos: solo se traducen al idioma de las cuatro
   * categorías nuevas para mostrarlas y filtrarlas.
   */
  legacyCategoryMap: {
    calzado: 'zapatos',
    accesorio: 'accesorios',
    abrigo: 'superior',
    vestido: 'superior',
    otro: 'accesorios'
  }
};
