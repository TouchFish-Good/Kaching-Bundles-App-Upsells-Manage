export type ListSort = { sortBy: string; sortDirection: 'asc' | 'desc' };
export type SortColumn = { key: string; label: string };
export declare const storeSortColumns: SortColumn[];
export declare const campaignSortColumns: SortColumn[];
export declare function readListSort(kind: 'stores' | 'campaigns', params: URLSearchParams): ListSort | null;
