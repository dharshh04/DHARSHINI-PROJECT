import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, UserPlus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input, FormField } from '@/components/ui/input';
import { Select } from '@/components/ui/controls';
import { PasswordInput, PasswordStrength } from '@/components/common/PasswordInput';
import { Notice } from '@/components/common/states';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { EDUCATION_LEVELS } from '@/utils/constants';
import { useDocumentTitle } from '@/hooks';

const schema = z
  .object({
    fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email address')),
    educationLevel: z.string({ error: 'Choose your education level' }).min(1, 'Choose your education level'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must contain a letter')
      .regex(/\d/, 'Password must contain a number'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

export default function Register() {
  useDocumentTitle('Create account');
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState('');
  const {
    register,
    handleSubmit,
    control,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { fullName: '', email: '', educationLevel: '', password: '', confirmPassword: '' } });

  const onSubmit = async (values) => {
    setFormError('');
    try {
      await registerUser(values);
      navigate('/onboarding', { replace: true });
    } catch (err) {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <h1 className="font-display text-[1.75rem] font-bold tracking-tight">Create your account</h1>
      <p className="text-muted-foreground mt-1.5 text-sm">Set up takes about two minutes — then your first study plan is ready.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4" noValidate>
        {formError && (
          <Notice tone="danger" icon={AlertCircle}>
            {formError}
          </Notice>
        )}
        <FormField label="Full name" htmlFor="fullName" error={errors.fullName?.message}>
          <Input id="fullName" autoComplete="name" placeholder="Your name" aria-invalid={!!errors.fullName} {...register('fullName')} />
        </FormField>
        <FormField label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} {...register('email')} />
        </FormField>
        <FormField label="Education level" htmlFor="educationLevel" error={errors.educationLevel?.message}>
          <Controller
            name="educationLevel"
            control={control}
            render={({ field }) => <Select id="educationLevel" value={field.value} onValueChange={field.onChange} options={EDUCATION_LEVELS} placeholder="Choose your level" />}
          />
        </FormField>
        <FormField label="Password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" placeholder="At least 8 characters" aria-invalid={!!errors.password} {...register('password')} />
          <PasswordStrength value={watch('password')} />
        </FormField>
        <FormField label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
          <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="Repeat your password" aria-invalid={!!errors.confirmPassword} {...register('confirmPassword')} />
        </FormField>
        <Button type="submit" variant="gradient" size="lg" className="w-full" loading={isSubmitting}>
          {!isSubmitting && <UserPlus />} Create account
        </Button>
      </form>
      <p className="text-muted-foreground mt-8 text-center text-sm">
        Already have an account?{' '}
        <Link to="/login" className="text-primary font-semibold hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
