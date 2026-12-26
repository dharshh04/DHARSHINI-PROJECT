import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowLeft, MailCheck, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, FormField } from '@/components/ui/input';
import { Notice } from '@/components/common/states';
import { authApi } from '@/services';
import { getErrorMessage } from '@/services/api';
import { useDocumentTitle } from '@/hooks';

const schema = z.object({ email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email address')) });

export default function ForgotPassword() {
  useDocumentTitle('Reset password');
  const [sent, setSent] = useState(null);
  const [formError, setFormError] = useState('');
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const onSubmit = async (values) => {
    setFormError('');
    try {
      const res = await authApi.forgotPassword(values);
      setSent(res.message);
    } catch (err) {
      setFormError(getErrorMessage(err));
    }
  };

  if (sent) {
    return (
      <div className="text-center">
        <span className="bg-success/12 text-success-foreground mx-auto flex size-14 items-center justify-center rounded-2xl">
          <MailCheck className="size-6" />
        </span>
        <h1 className="font-display mt-5 text-2xl font-bold">Check your inbox</h1>
        <p className="text-muted-foreground mt-2 text-sm">{sent}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          We sent it to <span className="text-foreground font-medium">{getValues('email')}</span>. The link expires in 1 hour.
        </p>
        <Button asChild variant="outline" className="mt-8">
          <Link to="/login">
            <ArrowLeft /> Back to sign in
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <Link to="/login" className="text-muted-foreground hover:text-foreground mb-6 inline-flex items-center gap-1.5 text-sm">
        <ArrowLeft className="size-4" /> Back to sign in
      </Link>
      <h1 className="font-display text-[1.75rem] font-bold tracking-tight">Forgot your password?</h1>
      <p className="text-muted-foreground mt-1.5 text-sm">Enter your account email and we’ll send you a secure reset link.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4" noValidate>
        {formError && (
          <Notice tone="danger" icon={AlertCircle}>
            {formError}
          </Notice>
        )}
        <FormField label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} {...register('email')} />
        </FormField>
        <Button type="submit" variant="gradient" size="lg" className="w-full" loading={isSubmitting}>
          {!isSubmitting && <Send />} Send reset link
        </Button>
      </form>
    </div>
  );
}
