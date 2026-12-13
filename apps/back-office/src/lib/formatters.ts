import { formatInrFromMinor } from '@multi-store-retail-erp/utils';

export function formatMoney(minor: number): string {
  return formatInrFromMinor(minor);
}
