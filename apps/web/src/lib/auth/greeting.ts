export function greetingForHour(hour: number): "morning" | "afternoon" | "evening" {
  if (hour < 12) {
    return "morning";
  }
  if (hour < 17) {
    return "afternoon";
  }
  return "evening";
}

export function formatHomeDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

export function teacherGreeting(firstName: string, date: Date = new Date()): string {
  const part = greetingForHour(date.getHours());
  return `Good ${part}, ${firstName}.`;
}
