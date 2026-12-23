import type { Watch } from '../types';

type StockItem = Pick<Watch, 'stockNumber' | 'brand' | 'model' | 'reference' | 'createdAt'>;

export function inventoryList<T extends StockItem>(stock: T[], query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return stock
    .filter(watch => {
      const label = [watch.stockNumber, watch.brand, watch.model, watch.reference].join(' ').toLowerCase();
      return words.every(word => /^ah\d{0,5}$/.test(word)
        ? watch.stockNumber?.toLowerCase().startsWith(word)
        : label.includes(word));
    })
    .sort((a, b) =>
      Number(!a.stockNumber) - Number(!b.stockNumber) ||
      (a.stockNumber || '').localeCompare(b.stockNumber || '') ||
      b.createdAt.localeCompare(a.createdAt),
    );
}
