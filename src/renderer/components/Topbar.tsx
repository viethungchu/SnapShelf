import { ChevronRight } from 'lucide-react';

export function Topbar({
  crumbs,
  right,
}: {
  crumbs: string[];
  right?: React.ReactNode;
}) {
  return (
    <header className="topbar">
      <div className="topbar-crumbs">
        {crumbs.map((crumb, index) => (
          <span key={`${crumb}-${index}`} className="crumb">
            {index > 0 ? <ChevronRight size={13} /> : null}
            <span className={index === crumbs.length - 1 ? 'crumb-current' : undefined}>{crumb}</span>
          </span>
        ))}
      </div>
      <div className="topbar-right">{right}</div>
    </header>
  );
}
