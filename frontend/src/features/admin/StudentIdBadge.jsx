import React from 'react';
import StatusBadge from '../../components/ui/StatusBadge';

/** Whether staff have compared this person's student ID with the physical card. */
export default function StudentIdBadge({ person }) {
  if (!person?.student_id) return null;
  return person.student_id_verified_at ? <StatusBadge tone="green">ID verified</StatusBadge> : <StatusBadge tone="amber">ID not verified</StatusBadge>;
}
