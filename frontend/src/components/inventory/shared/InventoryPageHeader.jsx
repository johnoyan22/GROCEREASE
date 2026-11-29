export default function InventoryPageHeader({ title, description, children }) {
  return <div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h1 className="text-2xl font-bold text-gray-900">{title}</h1>{description && <p className="mt-1 max-w-3xl text-sm text-gray-600">{description}</p>}</div>{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}</div>;
}
