import { z } from 'zod';

export const createProductSchema = z.object({
  sku: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(255),
  unitPrice: z.coerce.number().finite().min(0)
});

export const upsertInventorySchema = z.object({
  branchId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.coerce.number().finite().min(0),
  reorderLevel: z.coerce.number().finite().min(0).optional()
});

export const createSaleSchema = z.object({
  branchId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.coerce.number().finite().positive()
});

export const createTransferSchema = z
  .object({
    fromBranchId: z.string().uuid(),
    toBranchId: z.string().uuid(),
    productId: z.string().uuid(),
    quantity: z.coerce.number().finite().positive()
  })
  .refine((data) => data.fromBranchId !== data.toBranchId, {
    message: 'Source and destination branches must be different',
    path: ['toBranchId']
  });

export const transferParamsSchema = z.object({
  transferId: z.string().uuid()
});
