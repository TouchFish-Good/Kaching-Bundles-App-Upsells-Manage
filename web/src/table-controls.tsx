import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp } from 'lucide-react';
import type { ListSort, SortColumn } from '../../shared/list-sorting.mjs';

export function SortableHeader({ column, sort, onSort }: { column: SortColumn; sort: ListSort; onSort: (key: string) => void }) {
  const active = sort.sortBy === column.key;
  const ascending = active && sort.sortDirection === 'asc';
  return <th scope="col" aria-sort={active ? ascending ? 'ascending' : 'descending' : 'none'}>
    <button type="button" className="table-sort-button" aria-label={`${column.label}：${ascending ? '降序' : '升序'}排序`} onClick={() => onSort(column.key)}>
      {column.label}<span className="table-sort-arrows" aria-hidden="true"><ChevronUp className={ascending ? 'is-active' : ''} /><ChevronDown className={active && !ascending ? 'is-active' : ''} /></span>
    </button>
  </th>;
}

export function MobileTableSort({ columns, sort, onChange }: { columns: SortColumn[]; sort: ListSort; onChange: (key: string, direction: 'asc' | 'desc') => void }) {
  return <div className="mobile-table-sort"><label className="select-label">排序<select value={sort.sortBy} onChange={event => onChange(event.target.value, 'asc')}>{columns.map(column => <option key={column.key} value={column.key}>{column.label}</option>)}</select></label>
    <button className="button secondary" type="button" onClick={() => onChange(sort.sortBy, sort.sortDirection === 'asc' ? 'desc' : 'asc')}>{sort.sortDirection === 'asc' ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />}{sort.sortDirection === 'asc' ? '升序' : '降序'}</button>
  </div>;
}

export function TablePager({ offset, count, total, pageSize = 25, onPage }: { offset: number; count: number; total: number; pageSize?: number; onPage: (offset: number) => void }) {
  return <div className="pager"><span>{total ? `${offset + 1}–${offset + count} / ${total}` : '0 条记录'}</span><div>
    <button className="icon-button" type="button" title="上一页" aria-label="上一页" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - pageSize))}><ArrowLeft size={17} aria-hidden="true" /></button>
    <button className="icon-button" type="button" title="下一页" aria-label="下一页" disabled={offset + count >= total} onClick={() => onPage(offset + pageSize)}><ArrowRight size={17} aria-hidden="true" /></button>
  </div></div>;
}
