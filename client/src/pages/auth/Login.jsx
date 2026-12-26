import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LogIn, Sparkles, AlertCircle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input, FormField, Label } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/controls';
import { PasswordInput } from '@/components/common/PasswordInput';
import { Notice } from '@/components/common/states';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { useDocumentTitle } from '@/hooks';

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Password is required'),
  remember: z.boolean(),
});

export default function Login() {
  useDocumentTitle('Sign in');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState('');
  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '', remember: true } });

  const onSubmit = async (values) => {
    setFormError('');
    try {
      const user = await login(values);
      const from = location.state?.from;
      navigate(!user.onboardingCompleted ? '/onboarding' : from && from !== '/login' ? from : '/dashboard', { replace: true });
    } catch (err) {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    }
  };

  const fillDemo = () => {
    setValue('email', 'demo@studymate.ai', { shouldValidate: true });
    setValue('password', 'Demo@12345', { shouldValidate: true });
  };

  return (
    <div>
      <h1 className="font-display text-[1.75rem] font-bold tracking-tight">Welcome back</h1>
      <p className="text-muted-foreground mt-1.5 text-sm">Sign in to continue your study plan.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4" noValidate>
        {formError && (
          <Notice tone="danger" icon={AlertCircle}>
            {formError}
          </Notice>
        )}
        <FormField label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} {...register('email')} />
        </FormField>
        <FormField
          label="Password"
          htmlFor="password"
          error={errors.password?.message}
          action={
            <Link to="/forgot-password" className="text-primary text-xs font-medium hover:underline">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput id="password" autoComplete="current-password" placeholder="••••••••" aria-invalid={!!errors.password} {...register('password')} />
        </FormField>
        <div className="flex items-center gap-2">
          <Controller name="remember" control={control} render={({ field }) => <Checkbox id="remember" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />} />
          <Label htmlFor="remember" className="text-sm font-normal">
            Keep me signed in for 30 days
          </Label>
        </div>
        <Button type="submit" variant="gradient" size="lg" className="w-full" loading={isSubmitting}>
          {!isSubmitting && <LogIn />} Sign in
        </Button>
      </form>

      {import.meta.env.DEV && (
        <button type="button" onClick={fillDemo} className="border-primary/30 bg-primary/5 hover:bg-primary/10 mt-4 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed p-3 text-left text-sm transition-colors">
          <Sparkles className="text-primary size-4 shrink-0" />
          <span>
            <span className="font-semibold">Use the demo account</span>
            <span className="text-muted-foreground block text-xs">Fills demo@studymate.ai — available after running the database seed</span>
          </span>
        </button>
      )}

      <p className="text-muted-foreground mt-8 text-center text-sm">
        New to StudyMate AI?{' '}
        <Link to="/register" className="text-primary font-semibold hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
