export const SkeletonTable = ({ rows = 5, cols = 4 }) => (
  <div className="card divide-y divide-ink-100 overflow-hidden" aria-label="Loading" role="status">
    {Array.from({ length: rows }).map((_, rowIndex) => (
      <div key={rowIndex} className="flex gap-4 px-4 py-3.5">
        {Array.from({ length: cols }).map((__, colIndex) => (
          <div key={colIndex} className="skeleton h-4 flex-1" />
        ))}
      </div>
    ))}
  </div>
);
