import { STATUS_MAP } from '../constants/index.ts';

export interface StatusChipProps {
  status: string;
}

export function StatusChip({ status }: StatusChipProps) {
  const meta = STATUS_MAP[status] || { label: status, cls: 'chip-grey' };
  return <span className={'chip ' + meta.cls}>{meta.label}</span>;
}
