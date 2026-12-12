import { Icon } from './icon.tsx';

export interface EmptyStateProps {
  icon: string;
  title: string;
  sub: string;
  action?: any;
}

export function EmptyState({ icon, title, sub, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <Icon name={icon} size={44} />
      <h3>{title}</h3>
      <p className="muted tiny">{sub}</p>
      {action || null}
    </div>
  );
}
