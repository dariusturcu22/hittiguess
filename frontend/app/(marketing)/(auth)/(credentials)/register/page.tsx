"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { Button } from "@/components/shadcn/button";
import { FormAlert } from "../form-alert";
import { GoogleSignIn } from "../google-sign-in";
import { ResendVerification } from "../resend-verification";
import { Input } from "@/components/shadcn/input";
import { PasswordInput } from "@/components/password-input";
import { BrowserSupportNotice } from "@/components/browser-support-notice";
import { registerErrorMessage } from "@/lib/register-error";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { useRegister } from "@/hooks/generated/authentication-management/authentication-management";
import {
  RegisterBody,
  registerBodyEmailMax,
  registerBodyPasswordMax,
  registerBodyPasswordMin,
  registerBodyUsernameMax,
  registerBodyUsernameMin,
} from "@/hooks/zod/authentication-management/authentication-management";
import { safeReturnToPath } from "@/lib/return-to";
import { useSearchParams } from "next/navigation";

const USERNAME_LENGTH_MESSAGE = `Use ${registerBodyUsernameMin} to ${registerBodyUsernameMax} characters.`;

const EMAIL_INVALID_MESSAGE = "Enter a valid email.";
const PASSWORD_LENGTH_MESSAGE = `Use ${registerBodyPasswordMin} to ${registerBodyPasswordMax} characters.`;

const RegisterFormSchema = RegisterBody
  .extend({
    username: z
      .string()
      .min(registerBodyUsernameMin, USERNAME_LENGTH_MESSAGE)
      .max(registerBodyUsernameMax, USERNAME_LENGTH_MESSAGE),
    email: z.email(EMAIL_INVALID_MESSAGE).max(registerBodyEmailMax, EMAIL_INVALID_MESSAGE),
    password: z
      .string()
      .min(registerBodyPasswordMin, PASSWORD_LENGTH_MESSAGE)
      .max(registerBodyPasswordMax, PASSWORD_LENGTH_MESSAGE),
    confirmPassword: z.string(),
    acceptedTerms: z.boolean().refine((accepted) => accepted, {
      message: "Confirm that you are at least 16 and accept the Terms and Privacy Policy",
    }),
  })
  .refine((formData) => formData.password === formData.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type RegisterFormValues = z.infer<typeof RegisterFormSchema>;

const AUTH_INPUT_CLASSES = "pub-input";

function ReturnToCapture({ onCapture }: { onCapture: (returnTo: string | null) => void }) {
  const searchParams = useSearchParams();

  useEffect(() => {
    onCapture(safeReturnToPath(searchParams.get("returnTo")));
  }, [searchParams, onCapture]);

  return null;
}

export default function RegisterPage() {
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const { mutate, isPending } = useRegister({
    mutation: {
      onSuccess: (_response, variables) => setRegisteredEmail(variables.data.email),
      onError: (error: unknown) => {
        setRegisterError(registerErrorMessage(error));
      },
    },
  });

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterFormSchema),
    defaultValues: {
      username: "",
      email: "",
      password: "",
      confirmPassword: "",
      acceptedTerms: false,
    },
  });

  function onSubmit(values: RegisterFormValues) {
    setRegisterError(null);
    mutate({
      data: {
        username: values.username,
        email: values.email,
        password: values.password,
        acceptedTerms: values.acceptedTerms,
      },
    });
  }

  // Registration issues no session, so the player opens the link in the email and then logs in.
  if (registeredEmail) {
    return (
      <div className="auth-step">
        <div role="status" className="w-full text-center">
          <h1 className="auth-title">Check your email</h1>
          <p className="pub-prose text-muted-foreground text-sm mt-2 mx-auto break-words">
            Open the link we sent to {registeredEmail}. Then log in.
          </p>
        </div>
        <Link
          href={returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : "/login"}
          className="pub-btn pub-btn-primary pub-btn-wide auth-submit"
        >
          Log in
        </Link>
        <ResendVerification email={registeredEmail} />
      </div>
    );
  }

  return (
    <>
      <Suspense fallback={null}>
        <ReturnToCapture onCapture={setReturnTo} />
      </Suspense>
      <h1 className="auth-title">Sign up</h1>

      <GoogleSignIn returnTo={returnTo} />

      <BrowserSupportNotice />

      <Form {...form}>
        <form method="post" noValidate onSubmit={form.handleSubmit(onSubmit)} className="auth-form">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
                    Name
                  </FormLabel>
                  <FormControl>
                    <Input autoComplete="nickname" placeholder={`${registerBodyUsernameMin} to ${registerBodyUsernameMax} characters`} className={AUTH_INPUT_CLASSES} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
                    Email
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="auth-password-pair">
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
                    Password
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem className="gap-[7px]">
                  <FormLabel className="auth-label">
                    Repeat it
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className={AUTH_INPUT_CLASSES}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            </div>

            <FormField
              control={form.control}
              name="acceptedTerms"
              render={({ field }) => (
                <FormItem className="gap-2">
                  <div className="flex items-center gap-3">
                    <FormControl>
                      <input
                        id="register-accept-terms"
                        type="checkbox"
                        checked={field.value}
                        onChange={(event) => field.onChange(event.target.checked)}
                        className="auth-checkbox auth-checkbox-native"
                      />
                    </FormControl>
                    <FormLabel
                      htmlFor="register-accept-terms"
                      className="block text-[13px] font-medium leading-snug text-muted-foreground"
                    >
                      I am at least 16 and accept the{" "}
                      <Link href="/terms" target="_blank" className="auth-link">
                        Terms of Service
                      </Link>{" "}
                      and{" "}
                      <Link href="/privacy" target="_blank" className="auth-link">
                        Privacy Policy
                      </Link>
                      .
                    </FormLabel>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormAlert message={registerError} />

            <Button className="pub-btn pub-btn-primary pub-btn-wide auth-submit" type="submit" disabled={isPending}>
              {isPending ? "Creating account..." : "Create account"}
            </Button>
        </form>
      </Form>

    </>
  );
}
