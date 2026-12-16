// Cart store — disposable device-local UI state (orders themselves live in env.DB).
// Kept outside React so the badge in the header, the cart page and the checkout page
// all observe the same source of truth.

import { STORAGE_KEYS } from '../../constants/index.ts';
import type { CartItem } from '../../types/index.ts';
import { trackAddToCart } from '../../lib/analytics.ts';

const listeners = new Set<() => void>();

/** Số túi tối đa mỗi dòng: khách lẻ 99; khách sỉ / đại lý / NPP đã duyệt được nâng lên (server báo qua /api/pricing). */
const STORED_MAX = 9999;
let maxQty = 99;
export function setCartMaxQty(value: number): void {
  maxQty = Math.max(1, Math.min(STORED_MAX, Math.floor(value) || 99));
}
export const getCartMaxQty = (): number => maxQty;

function read(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.cart);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item: any) => item && item.id)
      .map((item: any) => ({
        id: String(item.id),
        name: String(item.name || ''),
        thumb: String(item.thumb || ''),
        price: Number(item.price) || 0,
        qty: Math.min(STORED_MAX, Math.max(1, parseInt(item.qty, 10) || 1)),
        stock: Number(item.stock) || 999,
      }));
  } catch (_) {
    return [];
  }
}

let items: CartItem[] = read();

function persist(next: CartItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(next));
  } catch (_) {
    /* ignore quota errors */
  }
}

function commit(next: CartItem[]): void {
  items = next;
  persist(next);
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {
      /* ignore listener errors */
    }
  });
}

export function subscribeCart(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getCart = (): CartItem[] => items;

export const cartCount = (): number => items.reduce((sum, item) => sum + item.qty, 0);

export interface CartProductInput {
  id: string;
  name?: string;
  thumb?: string;
  price?: number;
  finalPrice?: number;
  stock?: number;
}

export function addToCart(product: CartProductInput, qty = 1): void {
  // "Giá liên hệ": không vào giỏ (server cũng từ chối đặt đơn với giá 0).
  if (!(Number(product.finalPrice || product.price) > 0)) return;
  const id = String(product.id);
  const limit = Number(product.stock) || maxQty;
  const price = Number(product.finalPrice || product.price) || 0;
  trackAddToCart({ item_id: id, item_name: product.name || id, price, quantity: qty });
  const existing = items.find((item) => item.id === id);

  if (existing) {
    commit(
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              qty: Math.min(maxQty, item.qty + qty, limit || maxQty),
              price: price || item.price,
              name: product.name || item.name,
              thumb: product.thumb || item.thumb,
            }
          : item,
      ),
    );
    return;
  }

  commit([
    ...items,
    {
      id,
      name: String(product.name || ''),
      thumb: String(product.thumb || ''),
      price,
      qty: Math.min(maxQty, Math.max(1, qty)),
      stock: limit || 999,
    },
  ]);
}

export function setQty(id: string, qty: number): void {
  const next = Math.min(maxQty, Math.max(1, parseInt(String(qty), 10) || 1));
  commit(items.map((item) => (item.id === id ? { ...item, qty: next } : item)));
}

export function removeItem(id: string): void {
  commit(items.filter((item) => item.id !== id));
}

/** Hoàn tác xoá: đưa dòng hàng vừa bỏ về đúng vị trí cũ (bỏ qua nếu đã có lại trong giỏ). */
export function restoreItem(item: CartItem, index: number): void {
  if (items.some((row) => row.id === item.id)) return;
  const next = items.slice();
  next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
  commit(next);
}

export function clearCart(): void {
  commit([]);
}
