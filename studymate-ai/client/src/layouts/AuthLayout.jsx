import { Outlet, Link } from 'react-router-dom';
import { BrainCircuit, CalendarCheck2, LineChart, Sparkles } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/Topbar';

const FEATURES = [
  { icon: CalendarCheck2, title: 'Timetables that fit your life', text: 'A deterministic scheduler builds conflict-free plans around your exams and study hours.' },
  { icon: BrainCircuit, title: 'An AI tutor for every subject', text: 'Explanations at your level, practice problems and exam strategies on demand.' },
  { icon: LineChart, title: 'Progress you can see', text: 'Weak-topic detection, revision reminders and an exam-readiness estimate.' },
];

export default function AuthLayout() {
  return (
    <div className="bg-background grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)] xl:grid-cols-[1fr_620px]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#4f46e5] via-[#6d28d9] to-[#7c3aed] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 opacity-30 [background:radial-gradient(circle_at_20%_20%,#22d3ee_0,transparent_35%),radial-gradient(circle_at_80%_70%,#a78bfa_0,transparent_40%)]" />
        <div className="relative">
          <Link to="/" className="inline-flex" aria-label="StudyMate AI">
            <Logo inverse />
          </Link>
        </div>
        <div className="relative my-auto max-w-lg">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
            <Sparkles className="size-3.5" /> Your intelligent study companion
          </p>
          <h1 className="font-display mt-5 text-4xl leading-tight font-bold tracking-tight xl:text-[2.75rem]">Plan smarter. Learn deeper. Walk into every exam ready.</h1>
          <ul className="mt-10 space-y-6">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
                  <f.icon className="size-5" />
                </span>
                <span>
                  <span className="block font-semibold">{f.title}</span>
                  <span className="mt-0.5 block text-sm text-white/75">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/60">© {new Date().getFullYear()} StudyMate AI</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between p-5 lg:justify-end">
          <span className="lg:hidden">
            <Logo />
          </span>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-12 sm:px-10">
          <div className="animate-fade-up w-full max-w-[420px]">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
}
