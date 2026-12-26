import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import AppLayout from '@/layouts/AppLayout';
import AuthLayout from '@/layouts/AuthLayout';
import { LogoMark } from '@/components/layout/Logo';

const Login = lazy(() => import('@/pages/auth/Login'));
const Register = lazy(() => import('@/pages/auth/Register'));
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/auth/ResetPassword'));
const Onboarding = lazy(() => import('@/pages/onboarding/Onboarding'));
const Dashboard = lazy(() => import('@/pages/dashboard/Dashboard'));
const Subjects = lazy(() => import('@/pages/subjects/Subjects'));
const SubjectDetail = lazy(() => import('@/pages/subjects/SubjectDetail'));
const Syllabus = lazy(() => import('@/pages/syllabus/Syllabus'));
const Planner = lazy(() => import('@/pages/planner/Planner'));
const CalendarPage = lazy(() => import('@/pages/calendar/CalendarPage'));
const Assistant = lazy(() => import('@/pages/assistant/Assistant'));
const Notes = lazy(() => import('@/pages/notes/Notes'));
const DocumentDetail = lazy(() => import('@/pages/notes/DocumentDetail'));
const Quizzes = lazy(() => import('@/pages/quizzes/Quizzes'));
const QuizDetail = lazy(() => import('@/pages/quizzes/QuizDetail'));
const Revision = lazy(() => import('@/pages/revision/Revision'));
const Analytics = lazy(() => import('@/pages/analytics/Analytics'));
const Focus = lazy(() => import('@/pages/focus/Focus'));
const Goals = lazy(() => import('@/pages/goals/Goals'));
const Notifications = lazy(() => import('@/pages/notifications/Notifications'));
const Settings = lazy(() => import('@/pages/settings/Settings'));
const NotFound = lazy(() => import('@/pages/NotFound'));

function FullScreenLoader() {
  return (
    <div className="bg-background flex min-h-dvh flex-col items-center justify-center gap-4" role="status" aria-label="Loading">
      <LogoMark className="size-12 animate-pulse" />
      <Loader2 className="text-muted-foreground size-5 animate-spin" />
    </div>
  );
}

/** Signed-in students only; unfinished onboarding is sent to the wizard first. */
function RequireAuth({ children, onboarding = false }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!onboarding && !user.onboardingCompleted) return <Navigate to="/onboarding" replace />;
  if (onboarding && user.onboardingCompleted) return <Navigate to="/dashboard" replace />;
  return children;
}

/** Signed-out pages (login/register) bounce signed-in students into the app. */
function PublicOnly({ children }) {
  const { status } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        <Route element={<AuthLayout />}>
          <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
          <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />
          <Route path="/forgot-password" element={<PublicOnly><ForgotPassword /></PublicOnly>} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Route>

        <Route path="/onboarding" element={<RequireAuth onboarding><Onboarding /></RequireAuth>} />

        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/subjects/:id" element={<SubjectDetail />} />
          <Route path="/syllabus" element={<Syllabus />} />
          <Route path="/planner" element={<Planner />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/assistant/:conversationId" element={<Assistant />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/notes/:id" element={<DocumentDetail />} />
          <Route path="/quizzes" element={<Quizzes />} />
          <Route path="/quizzes/:id" element={<QuizDetail />} />
          <Route path="/revision" element={<Revision />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/focus" element={<Focus />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
