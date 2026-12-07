export const storeSortColumns = [
  { key: 'handle', label: '店铺' }, { key: 'storeId', label: '店铺 ID' }, { key: 'campaignCount', label: '活动数量' }, { key: 'status', label: '安装状态' },
  { key: 'subscriptionState', label: '订阅状态' }, { key: 'plan', label: '套餐' }, { key: 'expiryAt', label: '到期/宽限时间' },
  { key: 'nextStartsAt', label: '下一期开始时间' }, { key: 'installedAt', label: '安装时间' }, { key: 'updatedAt', label: '安装状态更新时间' },
];
export const campaignSortColumns = [
  { key: 'name', label: '活动' }, { key: 'shopHandle', label: '商家' }, { key: 'status', label: '状态' },
  { key: 'platformDiscountState', label: '平台折扣' }, { key: 'scope', label: '范围' }, { key: 'tierCount', label: '档位' },
  { key: 'revision', label: '版本' }, { key: 'updatedAt', label: '最近更新' },
];

export function readListSort(kind, params) {
  const columns = kind === 'stores' ? storeSortColumns : campaignSortColumns;
  const suppliedKey = params.get('sortBy');
  const sortBy = suppliedKey ?? (kind === 'stores' ? 'updatedAt' : 'shopHandle');
  const sortDirection = params.get('sortDirection') ?? (suppliedKey ? 'asc' : kind === 'stores' ? 'desc' : 'asc');
  return columns.some(column => column.key === sortBy) && ['asc', 'desc'].includes(sortDirection) ? { sortBy, sortDirection } : null;
}
