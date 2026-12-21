export type UserRole = 'MSME_OWNER' | 'LENDER' | 'ADMIN';

export const USER_ROLES: { id: UserRole; labelKey: string; scopeKey: string }[] = [
  { id: 'MSME_OWNER', labelKey: 'roles.owner.label', scopeKey: 'roles.owner.scope' },
  { id: 'LENDER', labelKey: 'roles.lender.label', scopeKey: 'roles.lender.scope' },
  { id: 'ADMIN', labelKey: 'roles.admin.label', scopeKey: 'roles.admin.scope' },
];
