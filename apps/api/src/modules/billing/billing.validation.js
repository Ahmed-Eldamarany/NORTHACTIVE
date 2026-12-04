import { z } from 'zod';

export const checkoutSchema = z.object({
  planCode: z.enum(['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE']),
  billingInterval: z.enum(['MONTHLY', 'ANNUAL']).default('MONTHLY'),
  provider: z.enum(['MANUAL', 'STRIPE']).optional().default('MANUAL')
});
