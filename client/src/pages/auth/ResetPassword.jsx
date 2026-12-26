import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { AlertCircle, KeyRound, LinkIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/input';
import { PasswordInput, PasswordStrength } from '@/components/common/PasswordInput';
import { EmptyState, Notice } from '@/components/common/states';
import { authApi } from '@/services';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useDocumentTitle } from '@/hooks';

const schema = z
  .object({
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must contain a letter')
      .regex(/\d/, 'Password must contain a number'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

export default function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [formError, setFormError] = useState('');
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirmPassword: '' } });

  if (token.length < 32) {
    return (
      <EmptyState
        icon={LinkIcon}
        title="This reset link is invalid"
        description="Open the link from your email again, or request a new one."
        action={
          <Button asChild>
            <Link to="/forgot-password">Request a new link</Link>
          </Button>
        }
      />
    );
  }

  const onSubmit = async (values) => {
    setFormError('');
    try {
      const res = await authApi.resetPassword({ token, ...values });
      await refresh(); // the server cleared the session cookie
      toast.success(res.message || 'Password updated. Please sign in.');
      navigate('/login', { replace: true });
    } catch (err) {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <h1 className="font-display text-[1.75rem] font-bold tracking-tight">Choose a new password</h1>
      <p className="text-muted-foreground mt-1.5 text-sm">For your security, this signs you out on every device.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4" noValidate>
        {formError && (
          <Notice
            tone="danger"
            icon={AlertCircle}
            action={
              <Link to="/forgot-password" className="text-primary text-xs font-semibold whitespace-nowrap hover:underline">
                New link
              </Link>
            }
          >
            {formError}
          </Notice>
        )}
        <FormField label="New password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register('password')} />
          <PasswordStrength value={watch('password')} />
        </FormField>
        <FormField label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
          <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={!!errors.confirmPassword} {...register('confirmPassword')} />
        </FormField>
        <Button type="submit" variant="gradient" size="lg" className="w-full" loading={isSubmitting}>
          {!isSubmitting && <KeyRound />} Update password
        </Button>
      </form>
    </div>
  );
}
