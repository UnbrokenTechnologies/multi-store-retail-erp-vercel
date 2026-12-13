'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchProducts } from '../services/back-office.service';

export function useCatalog() {
  return useQuery({
    queryKey: ['back-office-products'],
    queryFn: fetchProducts,
  });
}
