

export function displayName(user) {
  const first = typeof user?.first_name === 'string' ? user.first_name.trim() : '';
  if (first) return first;
  const local = (user?.email || '').split('@')[0];
  return local || 'there';
}

export function personName(person) {
  if (!person) return 'Unknown';
  return [person.first_name, person.last_name].filter(Boolean).join(' ') || person.email;
}
