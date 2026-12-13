import { beforeEach, describe, expect, it } from 'vitest';
import { usePosCart } from '../../apps/retail-pos/src/hooks/use-pos-cart';
import type { PosCatalogProduct } from '../../apps/retail-pos/src/types/pos';

function makeProduct(overrides: Partial<PosCatalogProduct> = {}): PosCatalogProduct {
  return {
    id: 'prod-1',
    variantId: 'var-1',
    sku: 'SKU-001',
    name: 'Test Item',
    hsn: '6109',
    barcode: '8901234567890',
    categoryName: 'Apparel',
    sellingPriceMinor: 50000,
    taxRatePercent: 12,
    taxInclusive: true,
    availableStock: 0,
    storeAvailable: true,
    ...overrides,
  };
}

describe('Retail POS Cart Zero-Stock Guard', () => {
  beforeEach(() => {
    usePosCart.getState().clearCart();
  });

  it('does not add product to active cart when available stock is 0 or negative', () => {
    const zeroStock = makeProduct({ variantId: 'var-zero', availableStock: 0 });
    const negStock = makeProduct({ variantId: 'var-neg', availableStock: -3 });

    usePosCart.getState().addItem(zeroStock, 1);
    usePosCart.getState().addItem(negStock, 1);

    expect(usePosCart.getState().items).toHaveLength(0);
  });

  it('adds available products up to availableStock and refuses exceeding stock', () => {
    const inStock = makeProduct({ variantId: 'var-ok', availableStock: 2 });

    usePosCart.getState().addItem(inStock, 1);
    usePosCart.getState().addItem(inStock, 1);
    usePosCart.getState().addItem(inStock, 1);

    expect(usePosCart.getState().items).toHaveLength(1);
    expect(usePosCart.getState().items[0]?.quantity).toBe(2);

    usePosCart.getState().updateQty('var-ok', 5);
    expect(usePosCart.getState().items[0]?.quantity).toBe(2);
  });
});