const initials = (name: string) =>
  name
    .replace(/^dr\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

export function DoctorAvatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-teal-100 font-semibold text-teal-800 ${
        size === 'lg' ? 'size-14 text-lg' : 'size-11'
      }`}
    >
      {initials(name)}
    </span>
  )
}
