export default function StatusBadge({ status }) {
  const cls = {
    upcoming: 'badge-blue',
    paid:     'badge-green',
    overdue:  'badge-red',
  }
  return (
    <span className={`badge ${cls[status] ?? 'badge-neutral'}`}>
      {status}
    </span>
  )
}
