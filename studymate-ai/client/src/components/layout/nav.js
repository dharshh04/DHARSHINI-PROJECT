import {
  LayoutDashboard,
  BookOpen,
  ListTree,
  CalendarClock,
  CalendarDays,
  Bot,
  FileText,
  ClipboardCheck,
  RotateCcw,
  BarChart3,
  Timer,
  Target,
  Bell,
  Settings,
} from 'lucide-react';

export const NAV_SECTIONS = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Plan',
    items: [
      { to: '/subjects', label: 'My Subjects', icon: BookOpen },
      { to: '/syllabus', label: 'Syllabus', icon: ListTree },
      { to: '/planner', label: 'AI Study Planner', icon: CalendarClock },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    label: 'Learn',
    items: [
      { to: '/assistant', label: 'AI Study Assistant', icon: Bot },
      { to: '/notes', label: 'Notes Generator', icon: FileText },
      { to: '/quizzes', label: 'Quiz Center', icon: ClipboardCheck },
      { to: '/revision', label: 'Revision Center', icon: RotateCcw },
    ],
  },
  {
    label: 'Track',
    items: [
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/focus', label: 'Focus Center', icon: Timer },
      { to: '/goals', label: 'Goals', icon: Target },
      { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
    ],
  },
  {
    label: 'Account',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
];

export const NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);

/** Bottom bar on phones — the five most-used destinations. */
export const MOBILE_TABS = ['/dashboard', '/planner', '/assistant', '/quizzes', '/focus'].map((to) => NAV_ITEMS.find((i) => i.to === to));

export function titleForPath(pathname) {
  const hit = NAV_ITEMS.find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  return hit?.label ?? 'StudyMate AI';
}
