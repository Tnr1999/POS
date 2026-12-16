/** An item with this many left (or fewer) is "ใกล้หมด" everywhere in the app. */
export const LOW_STOCK = 5;

export const isLow = (stock: number) => stock <= LOW_STOCK;
