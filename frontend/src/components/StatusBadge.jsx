import React from 'react';
import {
  CheckCircle2,
  Clock,
  FileEdit,
  AlertTriangle,
  Eye,
  Lock,
} from 'lucide-react';

const STATUS_CONFIG = {
  Draft: { cls: 'badge-draft', Icon: FileEdit },
  'In Progress': { cls: 'badge-progress', Icon: Clock },
  'Under Lecturer Review': { cls: 'badge-review', Icon: Eye },
  'Pending HOD Approval': { cls: 'badge-pending', Icon: Lock },
  'Revision Required': { cls: 'badge-revision', Icon: AlertTriangle },
  Approved: { cls: 'badge-approved', Icon: CheckCircle2 },
};

export function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || { cls: 'badge-draft', Icon: Clock };
  const Icon = cfg.Icon;
  return (
    <span className={`badge ${cfg.cls}`} role="status">
      <Icon size={13} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
