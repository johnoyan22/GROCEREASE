export default function RecordTable({ columns, children, caption, minWidth = 560 }) {
  return <div className="max-w-full overflow-x-auto rounded-lg border border-gray-200 bg-white focus-visible:outline-2 focus-visible:outline-green-700"
    tabIndex={0} role="region" aria-label={caption || 'Table scroll area'}>
    <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-3 [&_tr]:align-top [&_tbody_tr:hover]:bg-gray-50 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-green-700"
      style={{ minWidth }}>
      {caption && <caption className="sr-only">{caption}</caption>}
      {columns && <thead className="bg-gray-50 text-xs text-gray-700"><tr>{columns.map(column => {
        const { title, numeric } = typeof column === 'string' ? { title: column } : column;
        return <th key={title} scope="col" className={'border-b border-gray-200 px-3 py-3 font-semibold ' + (numeric ? 'text-right' : 'text-left')}>{title}</th>;
      })}</tr></thead>}
      <tbody className="divide-y divide-gray-100">{children}</tbody>
    </table>
  </div>;
}
