/**
 * Returns the time-based greeting for a given local Date:
 * - 5:00 AM – 11:59 AM: Good Morning
 * - 12:00 PM – 4:59 PM: Good Afternoon
 * - 5:00 PM – 8:59 PM: Good Evening
 * - 9:00 PM – 4:59 AM: Good Night
 */
export function getTimeBasedGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good Morning';
  if (hour >= 12 && hour < 17) return 'Good Afternoon';
  if (hour >= 17 && hour < 21) return 'Good Evening';
  return 'Good Night';
}

/**
 * Resolves the display name for the greeting from the logged-in user profile,
 * falling back to role if no name is available.
 */
export function resolveGreetingDisplayName(user, fallbackRole = 'Admin') {
  const name = String(user?.name || user?.displayName || '').trim();
  if (name) return name;
  const role = String(user?.role || fallbackRole || 'Admin').trim();
  return role || 'Admin';
}
