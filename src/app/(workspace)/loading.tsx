export default function WorkspaceLoading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading workspace">
      <div className="skeleton h-32 w-full rounded-[20px]" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="skeleton h-28 rounded-[16px]" />
        <div className="skeleton h-28 rounded-[16px]" />
        <div className="skeleton h-28 rounded-[16px]" />
        <div className="skeleton h-28 rounded-[16px]" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="skeleton h-64 rounded-[16px]" />
        <div className="skeleton h-64 rounded-[16px]" />
      </div>
    </div>
  );
}
