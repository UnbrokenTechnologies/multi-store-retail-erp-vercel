'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchEmployees } from '../services/company.service';

export function useEmployees() {
  return useQuery({
    queryKey: ['company-employees'],
    queryFn: fetchEmployees,
  });
}
