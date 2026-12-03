const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function ageFromBirthDate(birthDate: string, today = new Date()): number | null {
  if (!ISO_DATE.test(birthDate)) return null
  const [year, month, day] = birthDate.split('-').map(Number)
  const born = new Date(year, month - 1, day)
  if (
    born.getFullYear() !== year ||
    born.getMonth() !== month - 1 ||
    born.getDate() !== day ||
    born > today
  ) return null

  let age = today.getFullYear() - year
  const birthdayPassed = today.getMonth() > month - 1 ||
    (today.getMonth() === month - 1 && today.getDate() >= day)
  if (!birthdayPassed) age -= 1
  return age >= 0 ? age : null
}

export function memberAge(member: { birthDate?: string; age: number }, today = new Date()) {
  return member.birthDate ? ageFromBirthDate(member.birthDate, today) ?? member.age : member.age
}

export function isSeniorAge(age: number) {
  return age >= 60
}

export function todayIsoDate(today = new Date()) {
  const offset = today.getTimezoneOffset()
  return new Date(today.getTime() - offset * 60_000).toISOString().slice(0, 10)
}
